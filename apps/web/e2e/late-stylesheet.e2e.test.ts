// The whole app over long lists in real browsers. While a stylesheet loads, WebKit gives an element
// that joins the page no box, so rows that load then have no height, and at the end of a list the
// shorter page moves the window. Only the app's own build splits its stylesheets as production does.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Page } from "playwright";
import { answer } from "./ordered-list/backend";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "late-stylesheet-"));
const ANSWER_MS = 100;
/** Rows come once the sidebar loads the other pages' code, and well before a late stylesheet does. */
const ROWS_MS = 1000;
const STYLESHEET_MS = 2500;
/**
 * By then a page has its rows and every stylesheet. The check only waits: reading a page's layout
 * while a stylesheet loads makes WebKit give the new rows their height.
 */
const LOADED_MS = 5000;
let server: ReturnType<typeof Bun.serve>;

const signedInAt = "2026-01-05T00:00:00.000Z";
const session = {
  user: {
    id: "user-1",
    name: "Collector",
    email: "collector@example.com",
    emailVerified: true,
    username: "collector",
    createdAt: signedInAt,
    updatedAt: signedInAt,
    currency: "USD",
    locale: "en-US",
    dateFormat: "MM/DD/YYYY",
    hasSeenOnboarding: true,
  },
  session: {
    id: "session-1",
    userId: "user-1",
    token: "token",
    expiresAt: "2099-01-05T00:00:00.000Z",
    createdAt: signedInAt,
    updatedAt: signedInAt,
  },
};

async function respond(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/auth/get-session") return Response.json(session);
  if (url.pathname.startsWith("/api/")) {
    await Bun.sleep(url.pathname.endsWith("/rows") ? ROWS_MS : ANSWER_MS);
    return answer(url);
  }
  const index = Bun.file(path.join(out, "index.html"));
  const file = Bun.file(path.join(out, url.pathname));
  if (url.pathname === "/" || !(await file.exists())) return new Response(index);
  if (url.pathname.endsWith(".css")) {
    const html = await index.text();
    if (!html.includes(url.pathname)) await Bun.sleep(STYLESHEET_MS);
  }
  return new Response(file, { headers: { "cache-control": "no-store" } });
}

beforeAll(() => {
  server = Bun.serve({ port: 0, fetch: respond });
  const build = Bun.spawnSync(
    ["bun", "run", "build", "--outDir", out, "--emptyOutDir", "--logLevel", "error"],
    {
      cwd: WEB,
      env: {
        ...process.env,
        VITE_SERVER_URL: server.url.origin,
        VITE_TURNSTILE_SITE_KEY: "e2e",
      },
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  if (build.exitCode !== 0) throw new Error("The app did not build");
});

afterAll(async () => {
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

const PLACES = ["orders", "collection", "orders/order-1"].flatMap((place) =>
  ["table", "gallery"].flatMap((view) =>
    // An Order's own page has one view.
    place === "orders/order-1" && view === "gallery"
      ? []
      : [360, 1280].map((width) => ({ place, view, width })),
  ),
);
type Place = (typeof PLACES)[number];

async function openAtEnd(browser: Browser, { place, view, width }: Place): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  await page.addInitScript((mode) => {
    for (const list of ["orders", "collection"]) {
      localStorage.setItem(`${list}:viewMode`, JSON.stringify(mode));
      localStorage.setItem(`${list}:galleryLayout`, JSON.stringify("square"));
    }
  }, view);
  await page.goto(new URL(place, server.url).href);
  await page.waitForTimeout(LOADED_MS);
  for (let jump = 0; jump < 3; jump += 1) {
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(ROWS_MS + 500);
  }
  return page;
}

/** Whether the window shows the page's end, give or take the pixels a row gets when it loads. */
const isAtEnd = (page: Page) =>
  page.evaluate(
    () => document.documentElement.scrollHeight - window.innerHeight - window.scrollY < 60,
  );

describe.each<[string, BrowserType]>([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
])("the app's pages while their code loads in %s", (_name, browserType) => {
  test("a reload at the end of a list stays at its end, in every list, view and width", async () => {
    const browser = await browserType.launch();
    const landings = await Promise.all(
      PLACES.map(async (place) => {
        const page = await openAtEnd(browser, place);
        const before = await isAtEnd(page);
        await page.reload();
        await page.waitForTimeout(LOADED_MS);
        return { ...place, before, after: await isAtEnd(page) };
      }),
    );
    await browser.close();
    expect(landings).toEqual(PLACES.map((place) => ({ ...place, before: true, after: true })));
  });
});
