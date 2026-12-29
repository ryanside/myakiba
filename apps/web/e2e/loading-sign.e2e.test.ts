import { afterAll, beforeAll, describe, expect, setDefaultTimeout } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Page } from "playwright";
import { testIn } from "./browser-test";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "loading-sign-"));
const NO_PRERENDERED_HOMEPAGE = "/?no-home";
let server: ReturnType<typeof Bun.serve>;

async function respond(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const file = Bun.file(path.join(out, url.pathname));
  if (url.pathname !== "/" && (await file.exists())) return new Response(file);
  const isHomepage = url.pathname === "/" && !url.search;
  return new Response(Bun.file(path.join(out, isHomepage ? "home.html" : "index.html")));
}

function run(...command: readonly string[]) {
  const { exitCode } = Bun.spawnSync([...command], {
    cwd: WEB,
    env: { ...process.env, VITE_SERVER_URL: server.url.origin, VITE_TURNSTILE_SITE_KEY: "e2e" },
    stdout: "inherit",
    stderr: "inherit",
  });
  if (exitCode !== 0) throw new Error(`${command.join(" ")} failed`);
}

beforeAll(() => {
  server = Bun.serve({ port: 0, fetch: respond });
  run("bun", "run", "vite", "build", "--manifest", "--outDir", out, "--logLevel", "error");
  run("bun", "scripts/prerender.ts", path.relative(WEB, out));
});

afterAll(async () => {
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

type Part = "styles" | "code" | "session";

async function open(browser: Browser, address: string) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const gates = {
    styles: Promise.withResolvers<undefined>(),
    code: Promise.withResolvers<undefined>(),
    session: Promise.withResolvers<undefined>(),
  } satisfies Record<Part, PromiseWithResolvers<undefined>>;
  await page.route("**/assets/**", async (route) => {
    await gates[route.request().url().endsWith(".css") ? "styles" : "code"].promise;
    await route.continue();
  });
  await page.route("**/api/**", async (route) => {
    await gates.session.promise;
    await route.fulfill({ json: null });
  });
  await page.goto(new URL(address, server.url).href, { waitUntil: "commit" });
  return { page, arrive: (part: Part) => gates[part].resolve() };
}

const signOf = (page: Page) => page.getByRole("img", { name: "Loading" });
const routersSpinnerOf = (page: Page) => page.locator("#app svg.animate-spin");

const firstPaint = (page: Page) =>
  page.waitForFunction(
    () => performance.getEntriesByName("first-contentful-paint").length > 0,
    undefined,
    { timeout: 10_000 },
  );

const countBlankFrames = (page: Page) =>
  page.evaluate(() => {
    document.documentElement.dataset.blankFrames = "0";
    const look = () => {
      const isBlank =
        document.body.textContent.trim() === "" &&
        ![...document.querySelectorAll("svg")].some((svg) => svg.checkVisibility());
      const { dataset } = document.documentElement;
      if (isBlank) dataset.blankFrames = String(Number(dataset.blankFrames) + 1);
      requestAnimationFrame(look);
    };
    look();
  });

const middleOf = async (locator: ReturnType<Page["locator"]>) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error("The spinner is not on the page");
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};

describe.each<[string, BrowserType]>([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
])("a cold visit in %s", (_name, browserType) => {
  const test = testIn(browserType, 60_000);

  test("a page shows that it loads before its stylesheet and code arrive, and until its content shows", async (browser) => {
    const { page, arrive } = await open(browser, "/login");
    await firstPaint(page);
    await signOf(page).waitFor({ timeout: 5000 });
    const start = await middleOf(signOf(page));
    await countBlankFrames(page);

    arrive("styles");
    arrive("code");
    await routersSpinnerOf(page).waitFor();
    expect(await middleOf(routersSpinnerOf(page))).toEqual(start);
    expect(await signOf(page).isVisible()).toBe(false);

    arrive("session");
    await page.getByRole("textbox", { name: "Email" }).waitFor();
    expect(await signOf(page).isVisible()).toBe(false);
    expect(await routersSpinnerOf(page).count()).toBe(0);
    expect(await page.locator("html").getAttribute("data-blank-frames")).toBe("0");
  });

  test.each(["/login", NO_PRERENDERED_HOMEPAGE])(
    "%s shows no content before its stylesheet arrives",
    async (browser, address) => {
      const { page, arrive } = await open(browser, address);
      arrive("session");
      arrive("code");
      await page.waitForTimeout(2000);
      expect(await page.locator("#app").textContent()).toBe("");
      expect(await signOf(page).isVisible()).toBe(true);

      arrive("styles");
      await page.getByRole("heading").first().waitFor();
      expect(await page.evaluate(() => getComputedStyle(document.body).margin)).toBe("0px");
      expect(await signOf(page).isVisible()).toBe(false);
    },
  );

  test.each(["/login", NO_PRERENDERED_HOMEPAGE])(
    "%s still opens when a stylesheet fails",
    async (browser, address) => {
      const page = await browser.newPage();
      await page.route("**/assets/*.css", (route) => route.fulfill({ status: 503 }));
      await page.route("**/api/**", (route) => route.fulfill({ json: null }));
      await page.goto(new URL(address, server.url).href, { waitUntil: "commit" });
      await page.getByRole("heading").first().waitFor({ timeout: 10_000 });
      expect(await signOf(page).isVisible()).toBe(false);
    },
  );

  test("the homepage still leads to /login when a stylesheet fails", async (browser) => {
    const page = await browser.newPage();
    await page.route("**/assets/*.css", (route) => route.fulfill({ status: 503 }));
    await page.route("**/api/**", (route) => route.fulfill({ json: null }));
    await page.goto(server.url.href);
    await page.locator("html[data-taken-over]").waitFor();
    await page.locator('a[href="/login"]').first().click();
    await page.getByRole("textbox", { name: "Email" }).waitFor({ timeout: 10_000 });
    expect(await signOf(page).isVisible()).toBe(false);
  });

  test("the homepage shows its own first view and no loading sign", async (browser) => {
    const { page } = await open(browser, "/");
    await page.getByRole("heading", { level: 1 }).waitFor();
    expect(await signOf(page).count()).toBe(0);
  });
});
