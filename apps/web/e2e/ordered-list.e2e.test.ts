// The Orders page over 2,000 Orders in real browsers. Only a browser lays rows out, scrolls them
// and restores the scroll on Back, so a DOM without layout cannot show any of this.
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Locator, Page } from "playwright";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "ordered-list-"));
let server: ReturnType<typeof Bun.serve>;

beforeAll(() => {
  const build = Bun.spawnSync(
    [
      "bun",
      "run",
      "e2e:build:ordered-list",
      "--outDir",
      out,
      "--emptyOutDir",
      "--logLevel",
      "error",
    ],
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
  if (build.exitCode !== 0) throw new Error("The ordered list harness did not build");
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const file = Bun.file(path.join(out, new URL(request.url).pathname));
      return new Response((await file.exists()) ? file : Bun.file(path.join(out, "index.html")));
    },
  });
});

afterAll(async () => {
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(300);
};
const requestsAfter = (page: Page, start: number) =>
  page.evaluate((from) => window.requests.slice(from), start);
const requestCount = (page: Page) => page.evaluate(() => window.requests.length);
const placeOf = async (element: Locator) => {
  const box = await element.boundingBox();
  if (!box) throw new Error("The element is not shown");
  return { x: box.x, y: box.y };
};

async function openOrders(browser: Browser, view = "table"): Promise<Page> {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.addInitScript((mode) => {
    localStorage.setItem("orders:viewMode", JSON.stringify(mode));
  }, view);
  await page.goto(`${server.url.href}orders`);
  await page.getByText("Order 0000").first().waitFor();
  return page;
}

/** The first Order's row near the middle of the window, once it has loaded. */
async function rowInView(page: Page): Promise<{ readonly id: string; readonly row: Locator }> {
  const found = await page.waitForFunction(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("tr[data-row^=order]")];
    return rows.find((row) => {
      const { top } = row.getBoundingClientRect();
      return top > 200 && top < window.innerHeight / 2;
    })?.dataset["row"];
  });
  const id = await found.jsonValue();
  if (id === undefined) throw new Error("No Order is in view");
  return { id, row: page.locator(`tr[data-row="${id}"]`) };
}

describe.each<[string, BrowserType]>([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
])("Orders loads as you scroll in %s", (_name, type) => {
  let browser: Browser;
  beforeAll(async () => {
    browser = await type.launch();
  });
  afterAll(() => browser.close());

  test.each(["table", "compact", "grid", "gallery"])(
    "the %s view scrolls from the first Order to the last with no blank window",
    async (view) => {
      const page = await openOrders(browser, view);
      const blanks = await page.evaluate(async () => {
        let blankWindows = 0;
        const steps = Array.from({ length: 12 }, (_, step) => (step + 1) * 1200);
        for (const y of [...steps, 40_000, document.documentElement.scrollHeight]) {
          window.scrollTo(0, y);
          let filled = false;
          // A jump fills in one frame. A busy machine can take a few more.
          for (let frame = 0; frame < 5 && !filled; frame += 1) {
            await new Promise(requestAnimationFrame);
            const middle = document.elementFromPoint(640, window.innerHeight / 2);
            filled = Boolean(middle?.closest("[data-index]"));
          }
          if (!filled) blankWindows += 1;
        }
        return blankWindows;
      });
      expect(blanks).toBe(0);
      const last =
        view === "gallery" ? page.getByLabel(/Order 1999/u) : page.getByText("Order 1999");
      await last.first().waitFor();
      expect(await page.getByText("2,000 orders").count()).toBe(1);
      expect(await page.locator("[data-index]").count()).toBeLessThan(60);
      await page.close();
    },
  );

  test("End shows the last Order and Home the first, past rows no scroll has shown", async () => {
    const page = await openOrders(browser);
    await page.keyboard.press("End");
    await page.getByText("Order 1999").first().waitFor();
    await page.waitForTimeout(500);
    expect(await page.getByText("Order 1999").first().isVisible()).toBe(true);

    await page.keyboard.press("Home");
    await page.waitForFunction(() => window.scrollY === 0);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.close();
  });

  test("an open edit survives a long scroll, and its save reads one id list and the mounted rows", async () => {
    const page = await openOrders(browser);
    await scrollTo(page, 40_000);
    const { row } = await rowInView(page);
    await row.getByRole("button", { name: /Order title/u }).click();
    const input = page.getByRole("textbox", { name: "Order title" });
    await input.fill("Renamed");

    await scrollTo(page, 5000);
    expect(await input.inputValue()).toBe("Renamed");
    await scrollTo(page, 40_000);
    expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);

    const start = await requestCount(page);
    await input.press("Enter");
    await page.waitForFunction(
      (from) => window.requests.slice(from).some((request) => request.includes("/orders/rows")),
      start,
    );
    await page.waitForTimeout(300);
    expect(await row.textContent()).toContain("Renamed");
    const made = await requestsAfter(page, start);
    expect(made.filter((request) => request.startsWith("PUT "))).toHaveLength(1);
    expect(made.filter((request) => request.includes("/orders/ids"))).toHaveLength(1);
    const rowsRead = made
      .filter((request) => request.includes("/orders/rows"))
      .flatMap((request) => new URL(request.slice(4), server.url).searchParams.getAll("ids"));
    expect(rowsRead).toHaveLength(await page.locator("tbody[data-index]").count());
    await page.close();
  });

  test("Back finds the same row at the same place, still expanded, without a request", async () => {
    const page = await openOrders(browser);
    await scrollTo(page, 40_000);
    const { id, row } = await rowInView(page);
    await row.getByRole("button", { name: "Expand row" }).click();
    const item = page.getByText(`Item 0 of ${id}`);
    await item.waitFor();
    await page.waitForTimeout(300);
    const before = await placeOf(row);

    await row.getByRole("link").first().click();
    await page.getByText("One Order").waitFor();
    const start = await requestCount(page);
    await page.goBack();
    await item.waitFor();
    await page.waitForTimeout(300);
    expect(await placeOf(row)).toEqual(before);
    expect(await requestsAfter(page, start)).toEqual([]);

    await page.goForward();
    await page.getByText("One Order").waitFor();
    await page.goBack();
    await item.waitFor();
    await page.waitForTimeout(300);
    expect(await placeOf(row)).toEqual(before);
    await page.close();
  });

  test("Select all takes every match, and a search starts at its first match", async () => {
    const page = await openOrders(browser);
    await page.getByRole("checkbox", { name: "Select all" }).click();
    await page.getByText("2,000 selected · 2,000 orders").waitFor();
    await scrollTo(page, 30_000);
    const { row } = await rowInView(page);
    expect(await row.getByRole("checkbox", { name: "Select row" }).isChecked()).toBe(true);

    await scrollTo(page, 0);
    await page.getByRole("textbox", { name: "Search Orders" }).fill("Order 19");
    await page.getByText("2,000 selected · 100 orders").waitFor();
    expect(await page.locator("tr[data-row^=order]").first().getAttribute("data-row")).toBe(
      "order-1900",
    );
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
    await page.close();
  });

  test("Tab moves through rows that mount as it goes", async () => {
    const page = await openOrders(browser);
    await page.getByRole("checkbox", { name: "Select row" }).first().focus();
    const seen = new Set<string>();
    for (let press = 0; press < 300; press += 1) {
      await page.keyboard.press("Tab");
      const index = await page.evaluate(
        () => document.activeElement?.closest<HTMLElement>("[data-index]")?.dataset["index"],
      );
      if (index === undefined) throw new Error(`Tab ${press} left the rows`);
      seen.add(index);
    }
    const reached = [...seen].map(Number);
    expect(reached).toEqual(Array.from({ length: reached.length }, (_, index) => index));
    expect(reached.length).toBeGreaterThan(20);
    await page.close();
  });

  test("a pinned column stays put and a resized one keeps its width far down the list", async () => {
    const page = await openOrders(browser);
    await page.evaluate(() => {
      localStorage.setItem("orders:columnPinning:v1", JSON.stringify({ left: ["title"] }));
      localStorage.setItem("orders:columnSizing:v1", JSON.stringify({ shop: 900 }));
    });
    await page.reload();
    await page.getByText("Order 0000").first().waitFor();
    await scrollTo(page, 40_000);
    const { row } = await rowInView(page);
    const title = row.getByRole("button", { name: /Order title/u });
    const shop = row.getByRole("button", { name: /Shop/u });
    const titleBefore = await placeOf(title);
    const shopBefore = await placeOf(shop);
    await row.evaluate((element) => {
      let scroller = element.parentElement;
      while (scroller && scroller.scrollWidth <= scroller.clientWidth)
        scroller = scroller.parentElement;
      scroller?.scrollBy(200, 0);
    });
    await page.waitForTimeout(200);
    expect(await placeOf(title)).toEqual(titleBefore);
    expect(await placeOf(shop)).toEqual({ ...shopBefore, x: shopBefore.x - 200 });
    await page.close();
  });
});
