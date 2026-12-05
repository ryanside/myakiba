// The Fill menu's suggestions, laid out by a real browser with the app's stylesheet. Unit tests run
// in a DOM that lays nothing out, so they cannot see a suggestion list sit on top of the Fill button.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "fill-menu-"));
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = Bun.spawnSync(
    ["bun", "run", "e2e:build:fill-menu", "--outDir", out, "--emptyOutDir", "--logLevel", "error"],
    {
      cwd: WEB,
      env: {
        ...process.env,
        VITE_SERVER_URL: "http://127.0.0.1:9",
        VITE_TURNSTILE_SITE_KEY: "e2e",
      },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error("The Fill menu harness did not build");
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const file = Bun.file(path.join(out, pathname === "/" ? "index.html" : pathname));
      return (await file.exists()) ? new Response(file) : new Response("", { status: 404 });
    },
  });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

/** Whether a click on the element reaches it: nothing else is on top at its centre or along its edges. */
function takesClicks(element: Element): boolean {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const points: [number, number][] = [
    [x, y],
    [x, box.top + 1],
    [x, box.bottom - 1],
    [box.left + 1, y],
    [box.right - 1, y],
  ];
  return points.every(([left, top]) => {
    const hit = document.elementFromPoint(left, top);
    return hit !== null && element.contains(hit);
  });
}

/** Opens a field of the menu and waits until typing reaches it. */
async function openField(page: Page, trigger: string, field: "Shop" | "Tags") {
  await page.goto(server.url.href);
  await page.getByRole("button", { name: trigger }).click();
  await page.getByRole("dialog", { name: "Fill all" }).getByRole("button", { name: field }).click();
  const input = page.locator(`#fill-${field.toLowerCase()}`);
  // The menu focuses and selects the field a moment after it opens.
  await input.evaluate(
    (element) =>
      new Promise<void>((resolve) => {
        const check = () =>
          document.activeElement === element ? resolve() : requestAnimationFrame(check);
        check();
      }),
  );
  // An open suggestion list hides the rest of the page from role queries, so the button goes by selector.
  return { input, fill: page.locator('button[type="submit"]') };
}

/** Types until two saved terms are suggested. */
async function suggest(page: Page, typed: string) {
  await page.keyboard.type(typed);
  const options = page.getByRole("option");
  await options.nth(1).waitFor();
  return options;
}

const filled = (page: Page, value: string) =>
  page.getByTestId("filled").getByText(value, { exact: true }).waitFor();

describe.each(["Fill from the top", "Fill from the bottom"])("%s", (trigger) => {
  test("with Shop suggestions open, a click on the Fill button fills what was typed", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { fill } = await openField(page, trigger, "Shop");
    await suggest(page, "Am");

    expect(await fill.evaluate(takesClicks)).toBe(true);
    await fill.click();
    await filled(page, "shop: Am");
    await page.close();
  });

  test("with Shop suggestions open, a click on a suggestion picks it", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { input, fill } = await openField(page, trigger, "Shop");
    const options = await suggest(page, "Am");

    expect(await options.allTextContents()).toEqual(["Amazon Japan", "AmiAmi"]);
    const suggestions = await options.all();
    const reached = suggestions.map((option) => option.evaluate(takesClicks));
    expect(await Promise.all(reached)).toEqual([true, true]);
    await options.nth(1).click();
    expect(await input.inputValue()).toBe("AmiAmi");
    await fill.click();
    await filled(page, "shop: AmiAmi");
    await page.close();
  });

  test("with Tags suggestions open, a click on the Fill button fills the tags already added", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { fill } = await openField(page, trigger, "Tags");
    // The Fill button takes no click until the fill has a tag.
    await page.keyboard.type("Prototype");
    await page.keyboard.press("Enter");
    await suggest(page, "Pr");

    expect(await fill.evaluate(takesClicks)).toBe(true);
    await fill.click();
    await filled(page, "tags: Prototype");
    await page.close();
  });
});
