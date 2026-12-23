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

async function openOrders(
  browser: Browser,
  view = "table",
  search = "",
  width = 1280,
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.setDefaultTimeout(10_000);
  await page.addInitScript((mode) => {
    const isMasonry = mode === "masonry";
    localStorage.setItem("orders:viewMode", JSON.stringify(isMasonry ? "gallery" : mode));
    localStorage.setItem("orders:galleryLayout", JSON.stringify(isMasonry ? mode : "square"));
  }, view);
  await page.goto(`${server.url.href}orders${search}`);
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
            // Two points, since one can fall in the gap between two lines of tiles.
            filled = [0, 40].some((below) =>
              document
                .elementFromPoint(600, window.innerHeight / 2 + below)
                ?.closest("tr, .contents"),
            );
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

  // At 1280 px this page has four columns of a whole number of pixels, whose heights add up with no
  // rounding error. At 1024 px it has three, a third of a pixel off, as the app has beside its sidebar.
  test.each(["grid", "gallery", "masonry"])(
    "the %s view keeps its height and its Orders as a mouse wheel turns, with tiles a fraction of a pixel high",
    async (view) => {
      const page = await openOrders(browser, view, "", 1024);
      const look = () =>
        page.evaluate(() => ({
          height: document.documentElement.scrollHeight,
          shown: [...document.querySelectorAll(".contents > *")].filter((tile) => {
            const { top, bottom } = tile.getBoundingClientRect();
            return bottom > 0 && top < window.innerHeight;
          }).length,
        }));
      await page.mouse.move(500, 500);
      let { height } = await look();
      let largestJump = 0;
      let blankWindows = 0;
      for (let notch = 0; notch < 80; notch += 1) {
        await page.mouse.wheel(0, 120);
        await page.waitForTimeout(50);
        const now = await look();
        largestJump = Math.max(largestJump, Math.abs(now.height - height));
        if (now.shown === 0) blankWindows += 1;
        ({ height } = now);
      }
      await page.waitForFunction(() => window.scrollY > 9000);
      expect(blankWindows).toBe(0);
      // A line that turns out taller than its estimate adds a few pixels.
      expect(largestJump).toBeLessThan(1000);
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

  test("an open popover and the fee typed in it survive a long scroll", async () => {
    const page = await openOrders(browser);
    await scrollTo(page, 40_000);
    const { row } = await rowInView(page);
    const total = row.getByRole("button", { name: /^\$/u });
    const before = await total.textContent();
    const withFee = Number(before?.slice(1)) + 2.34;
    await total.click();
    const shipping = page.getByRole("textbox", { name: "Shipping" });
    await shipping.fill("12.34");

    await scrollTo(page, 5000);
    expect(await shipping.inputValue()).toBe("$12.34");
    await scrollTo(page, 40_000);
    expect(await shipping.evaluate((element) => element === document.activeElement)).toBe(true);
    await shipping.press("Enter");
    await shipping.waitFor({ state: "detached" });
    // Its shipping was $10.00.
    expect(await total.textContent()).toBe(`$${withFee.toFixed(2)}`);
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

  /** The first Order in the window, and where its top is. */
  const firstShown = (page: Page) =>
    page.evaluate(() => {
      const isTable = document.querySelector("tr[data-row]") !== null;
      const shown = [
        ...document.querySelectorAll<HTMLElement>(
          isTable ? "tr[data-row^=order]" : ".contents > *",
        ),
      ].find((element) => element.getBoundingClientRect().bottom > 0);
      return {
        title: /Order \d{4}/u.exec(shown?.outerHTML ?? "")?.[0],
        top: shown?.getBoundingClientRect().top,
        y: window.scrollY,
      };
    });

  test.each([
    ["table", 1200],
    ["table", 36_000],
    ["compact", 36_000],
    ["grid", 36_000],
    ["gallery", 1200],
    ["gallery", 36_000],
    ["masonry", 36_000],
  ])("a reload of the %s view at %d px comes back to the same place", async (view, y) => {
    const page = await openOrders(browser, view);
    await scrollTo(page, y);
    const before = await firstShown(page);
    await page.reload();
    await page.waitForFunction(() => window.scrollY > 1000);
    await page.waitForTimeout(500);
    const after = await firstShown(page);
    // Rows shift the place a little as they are measured, and masonry tiles have no estimate.
    expect(Math.abs(after.y - before.y)).toBeLessThan(view === "masonry" ? 800 : 50);
    await page.close();
  });

  test("a scroll made while a reload still loads the list wins over the old place", async () => {
    const page = await openOrders(browser);
    await scrollTo(page, 36_000);
    await page.addInitScript(() => {
      window.latency = 1500;
    });
    await page.reload();
    await page.waitForFunction(() => window.scrollY > 0);
    await page.mouse.move(500, 500);
    await page.mouse.wheel(0, -60);
    await page.getByText("Order 0000").first().waitFor();
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => window.scrollY)).toBeLessThan(1000);
    await page.close();
  });

  test.each([
    ["table", 360],
    ["compact", 360],
    ["grid", 360],
    ["gallery", 360],
    ["masonry", 360],
    ["table", 1280],
    ["gallery", 1280],
  ])(
    "the end of the %s view at %d px scrolls above the action bar, which moves nothing",
    async (view, width) => {
      const page = await openOrders(browser, view, "", width);
      const toEnd = async () => {
        for (let turn = 0; turn < 4; turn += 1) {
          await scrollTo(page, 10_000_000);
        }
      };
      const endOfList = () =>
        page.evaluate(() => {
          const shown = document.querySelectorAll("tr[data-row^=order], .contents > *");
          return Math.max(...[...shown].map((element) => element.getBoundingClientRect().bottom));
        });
      const roomBelow = () => page.evaluate(() => getComputedStyle(document.body).paddingBottom);
      const checkboxes = page.getByRole("checkbox", { name: /^Select (row|Order)/u });

      await toEnd();
      expect(await roomBelow()).toBe("0px");
      // A tile shows its checkbox only under the pointer, so the keyboard checks it.
      await checkboxes.last().focus();
      await toEnd();
      const endBefore = await endOfList();
      await page.keyboard.press("Space");
      const bar = page.getByRole("toolbar");
      await bar.waitFor();
      await page.waitForTimeout(300);
      expect(Math.abs((await endOfList()) - endBefore)).toBeLessThan(2);

      await toEnd();
      const endAboveBar = await endOfList();
      const { y: barTop } = await placeOf(bar);
      expect(endAboveBar).toBeLessThanOrEqual(barTop);

      await page.keyboard.press("Escape");
      await bar.waitFor({ state: "detached" });
      await page.waitForTimeout(100);
      expect(Math.abs((await endOfList()) - endAboveBar)).toBeLessThan(2);
      await page.evaluate(() => window.scrollBy(0, -400));
      await page.waitForTimeout(100);
      expect(await roomBelow()).toBe("0px");
      await page.close();
    },
  );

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

  test("a rename that moves its row leaves the page in place, the focus on the row and another row's open editor", async () => {
    const page = await openOrders(browser, "table", "?sort=title&order=asc");
    await scrollTo(page, 40_000);
    const { id, row } = await rowInView(page);
    const above = page.locator(`tr[data-row="order-${Number(id.slice(6)) - 1}"]`);
    const title = row.getByRole("button", { name: /Order title/u });
    const editor = page.getByRole("textbox", { name: "Order title" });
    await title.click();
    const scrolledTo = await page.evaluate(() => window.scrollY);
    await editor.fill("Order 0000 renamed");
    await editor.press("Enter");
    await page.waitForFunction(
      (moved) =>
        document.querySelector(`tr[data-row="${moved}"]`)?.getAttribute("aria-rowindex") === "3",
      id,
    );
    await page.waitForTimeout(300);
    const moved = (await page.evaluate(() => window.scrollY)) - scrolledTo;
    expect(Math.abs(moved)).toBeLessThan(3);
    expect(await title.evaluate((element) => element === document.activeElement)).toBe(true);

    await page.evaluate(() => {
      window.latency = 600;
    });
    await above.getByRole("button", { name: /Order title/u }).click();
    await editor.fill("Order 0000 too");
    await editor.press("Enter");
    const next = page.locator(`tr[data-row="order-${Number(id.slice(6)) - 2}"]`);
    await next.getByRole("button", { name: /Order title/u }).click();
    await editor.fill("Still typing");
    const placeInList = await next.getAttribute("aria-rowindex");
    await page.waitForTimeout(2500);
    expect(Number(await next.getAttribute("aria-rowindex"))).toBe(Number(placeInList) + 1);
    expect(await editor.inputValue()).toBe("Still typing");
    expect(await editor.evaluate((element) => element === document.activeElement)).toBe(true);
    await page.close();
  });

  test.each(["grid", "gallery", "masonry"])(
    "a rename in the %s view that moves its tile keeps the focus on it, and another tile's open sheet",
    async (view) => {
      const page = await openOrders(browser, view, "?sort=title&order=asc");
      await scrollTo(page, 6000);
      const editButton = (title: string) =>
        page
          .getByRole("checkbox", { name: `Select ${title}`, exact: true })
          .locator("xpath=following::button[contains(., 'Edit order')][1]");
      const names = await page.evaluate(() =>
        [...document.querySelectorAll("[role=checkbox][aria-label^='Select Order']")]
          .filter((box) => {
            const { top } = box.getBoundingClientRect();
            return top > 0 && top < window.innerHeight;
          })
          .map((box) => box.getAttribute("aria-label")?.slice("Select ".length) ?? ""),
      );
      const [open = "", second = ""] = names;
      const moved = names.at(-1) ?? "";
      const sheetTitle = page.getByLabel("Title", { exact: true });
      const isFocused = (title: string) =>
        editButton(title).evaluate((element) => element === document.activeElement);
      const rename = async (from: string, to: string) => {
        await editButton(from).press("Enter");
        await sheetTitle.fill(to);
        await sheetTitle.press("Enter");
        await sheetTitle.waitFor({ state: "detached" });
      };

      // One tile fewer above moves each tile by one, so within its line it keeps its height.
      const heightOf = async (title: string) => {
        const { y } = await placeOf(editButton(title));
        return y;
      };
      const before = await heightOf(open);
      await rename(moved, "Order 0000 renamed");
      await page.waitForTimeout(500);
      if (view === "masonry") {
        expect(await editButton(open).isVisible()).toBe(true);
      } else {
        expect(Math.abs((await heightOf(open)) - before)).toBeLessThan(3);
      }
      expect(await isFocused("Order 0000 renamed")).toBe(true);

      await page.evaluate(() => {
        window.latency = 700;
      });
      await rename(second, "Order 0000 too");
      await editButton(open).press("Enter");
      await sheetTitle.fill("Still typing");
      await page.waitForTimeout(2500);
      expect(await sheetTitle.inputValue()).toBe("Still typing");
      await page.keyboard.press("Escape");
      await sheetTitle.waitFor({ state: "detached" });
      expect(await isFocused(open)).toBe(true);
      await page.close();
    },
  );
});
