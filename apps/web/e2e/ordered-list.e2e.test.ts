import { afterAll, beforeAll, describe, expect, setDefaultTimeout } from "bun:test";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, Locator, Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./ordered-list/serve";

setDefaultTimeout(120_000);

let server: Awaited<ReturnType<typeof serveHarness>>;
beforeAll(async () => {
  server = await serveHarness();
});
afterAll(() => server.stop());

const scrollTo = async (page: Page, y: number) => {
  await page.evaluate((top) => window.scrollTo(0, top), y);
  await page.waitForTimeout(300);
};
const standStill = (page: Page) =>
  page.evaluate(async () => {
    const seen = () => {
      const isLoading = [...document.querySelectorAll('[data-slot="skeleton"]')].some((element) => {
        const { top, bottom } = element.getBoundingClientRect();
        return bottom > 0 && top < window.innerHeight;
      });
      return isLoading ? "" : `${window.scrollY} ${document.documentElement.scrollHeight}`;
    };
    let last = seen();
    let since = performance.now();
    while (last === "" || performance.now() - since < 500) {
      await new Promise(requestAnimationFrame);
      const now = seen();
      if (now === last) continue;
      last = now;
      since = performance.now();
    }
  });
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
  page.setDefaultTimeout(30_000);
  await page.addInitScript((mode) => {
    const isMasonry = mode === "masonry";
    localStorage.setItem("orders:viewMode", JSON.stringify(isMasonry ? "gallery" : mode));
    localStorage.setItem("orders:galleryLayout", JSON.stringify(isMasonry ? mode : "square"));
  }, view);
  await page.goto(`${server.href}orders${search}`);
  await page.getByText("Order 0000").first().waitFor();
  return page;
}

async function rowInView(page: Page): Promise<{ readonly id: string; readonly row: Locator }> {
  const found = await page.waitForFunction(() => {
    const rows = [...document.querySelectorAll<HTMLElement>("tr[data-row]")];
    return rows.find((row) => {
      const { top } = row.getBoundingClientRect();
      return top > 200 && top < window.innerHeight / 2;
    })?.dataset["row"];
  });
  const id = await found.jsonValue();
  if (id === undefined) throw new Error("No row is in view");
  return { id, row: page.locator(`tr[data-row="${id}"]`) };
}

const blankWindows = (page: Page): Promise<number> =>
  page.evaluate(async () => {
    let blanks = 0;
    const steps = Array.from({ length: 12 }, (_, step) => (step + 1) * 1200);
    for (const y of [...steps, 40_000, document.documentElement.scrollHeight]) {
      window.scrollTo(0, y);
      let filled = false;
      for (let frame = 0; frame < 5 && !filled; frame += 1) {
        await new Promise(requestAnimationFrame);
        filled = [0, 40].some((below) =>
          [100, 600].some((x) =>
            document
              .elementFromPoint(x, window.innerHeight / 2 + below)
              ?.closest("tr, [data-slot=tile]"),
          ),
        );
      }
      if (!filled) blanks += 1;
    }
    return blanks;
  });

async function expectSteadyWheel(page: Page): Promise<void> {
  const look = () =>
    page.evaluate(() => ({
      height: document.documentElement.scrollHeight,
      shown: [...document.querySelectorAll("[data-tile]")].filter((tile) => {
        const { top, bottom } = tile.getBoundingClientRect();
        return bottom > 0 && top < window.innerHeight;
      }).length,
    }));
  await page.mouse.move(500, 500);
  let { height } = await look();
  let largestJump = 0;
  let blanks = 0;
  for (let notch = 0; notch < 80; notch += 1) {
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(50);
    const now = await look();
    largestJump = Math.max(largestJump, Math.abs(now.height - height));
    if (now.shown === 0) blanks += 1;
    ({ height } = now);
  }
  await page.waitForFunction(() => window.scrollY > 9000);
  expect(blanks).toBe(0);
  expect(largestJump).toBeLessThan(1000);
}

type ShownTile = {
  readonly id: string | undefined;
  readonly left: number;
  readonly top: number;
  readonly bottom: number;
};

/**
 * The tiles in the window as the next frame paints them, and what they still wait for. A frame lays
 * out, then tells the page's observers of new sizes, then paints. A gallery moves its tiles when it
 * is told, and an observer made now is told after it. Between frames a picture can be complete while
 * the tiles below it stand where they stood before it came.
 */
const tilesAsPainted = (page: Page) =>
  page.evaluate(async () => {
    await new Promise<null>((resolve) => {
      new ResizeObserver((_, observer) => {
        observer.disconnect();
        resolve(null);
      }).observe(document.body);
    });
    const shown = [...document.querySelectorAll<HTMLElement>("[data-tile]")].filter((tile) => {
      const { top, bottom } = tile.getBoundingClientRect();
      return bottom > 0 && top < window.innerHeight;
    });
    const pictures = shown.flatMap((tile) => [...tile.querySelectorAll("img")]);
    return {
      tiles: shown.map((tile): ShownTile => {
        const { left, top, bottom } = tile.getBoundingClientRect();
        const id = tile.dataset["tile"];
        return { id, left, top: Math.round(top), bottom: Math.round(bottom) };
      }),
      late: [
        ...(pictures.length === 0 ? ["any picture"] : []),
        ...pictures.filter(({ complete }) => !complete).map(({ src }) => src),
        ...shown
          .filter((tile) => tile.querySelector('[data-slot="skeleton"]'))
          .map((tile) => `the row of ${tile.dataset["tile"]}`),
      ],
    };
  });

/** The tiles in the window once their rows and pictures have come and two frames paint them alike. */
const settledTiles = async (page: Page): Promise<readonly ShownTile[]> => {
  const end = Date.now() + 10_000;
  let before = await tilesAsPainted(page);
  while (Date.now() < end) {
    const now = await tilesAsPainted(page);
    if (now.late.length === 0 && Bun.deepEquals(now.tiles, before.tiles)) return now.tiles;
    before = now;
  }
  throw new Error(`The tiles never settled. Still to come: ${before.late.join(", ") || "nothing"}`);
};

/** The columns with a wrong gap between two tiles, or with room for one more at either end of the window. */
const columnsWithHoles = (tiles: readonly ShownTile[], windowHeight: number): number[] =>
  [...Map.groupBy(tiles, ({ left }) => left)].flatMap(([left, column]) => {
    const edges = column.toSorted((a, b) => a.top - b.top);
    const hasHole = edges.some(({ top, bottom }, index) => {
      const next = edges[index + 1];
      if (index === 0 && top - 8 > 1) return true;
      return next ? Math.abs(next.top - bottom - 8) > 1 : bottom + 8 < windowHeight - 1;
    });
    return hasHole ? [left] : [];
  });

const scrollMasonry = (page: Page, step: number, steps: number) =>
  page.evaluate(
    async ([by, count]) => {
      const look = () => {
        const tiles = new Map<string, DOMRect>();
        for (const tile of document.querySelectorAll<HTMLElement>("[data-tile]")) {
          tiles.set(tile.dataset["tile"] ?? "", tile.getBoundingClientRect());
        }
        return tiles;
      };
      const isShown = ({ top, bottom }: DOMRect) => bottom > 0 && top < window.innerHeight;
      // A frame lays out, then tells the page's observers of new sizes, then paints. An observer made
      // now is told after the page's own.
      const lookAsPainted = () =>
        new Promise<ReturnType<typeof look>>((resolve) => {
          new ResizeObserver((_, observer) => {
            observer.disconnect();
            resolve(look());
          }).observe(document.body);
        });
      const columnsThatGrow = (from: ReturnType<typeof look>, to: ReturnType<typeof look>) =>
        new Set(
          [...to].flatMap(([name, { left, height }]) =>
            Math.abs((from.get(name)?.height ?? height) - height) > 0.1 ? [left] : [],
          ),
        );
      const wrongGaps = new Set<number>();
      const changedColumn = new Set<string>();
      let mostSlid = 0;
      let mostMounted = 0;
      let before = await lookAsPainted();
      for (let done = 0; done < count; done += 1) {
        const mounted = new Set(document.querySelectorAll("[data-slot=tile]"));
        window.scrollBy(0, by);
        await new Promise(requestAnimationFrame);
        const now = await lookAsPainted();
        const columns = new Map<number, DOMRect[]>();
        const moves: number[] = [];
        const isGrowing = columnsThatGrow(before, now);
        for (const [name, box] of now) {
          if (!isShown(box)) continue;
          columns.set(box.left, [...(columns.get(box.left) ?? []), box]);
          const was = before.get(name);
          if (was === undefined || !isShown(was)) continue;
          if (was.left !== box.left) changedColumn.add(name);
          if (!isGrowing.has(box.left)) moves.push(box.top - was.top);
        }
        for (const column of columns.values()) {
          column.sort((a, b) => a.top - b.top);
          for (const [index, box] of column.entries()) {
            const above = column[index - 1];
            const gap = above === undefined ? 8 : box.top - above.bottom;
            if (Math.abs(gap - 8) > 0.5) wrongGaps.add(Math.round(gap));
          }
        }
        if (moves.length > 0)
          mostSlid = Math.max(mostSlid, Math.max(...moves) - Math.min(...moves));
        const fresh = [...document.querySelectorAll("[data-slot=tile]")];
        mostMounted = Math.max(mostMounted, fresh.filter((tile) => !mounted.has(tile)).length);
        before = now;
      }
      const edges = [...document.querySelectorAll("[data-tile]")].map((tile) =>
        tile.getBoundingClientRect(),
      );
      return {
        wrongGaps: [...wrongGaps],
        changedColumn: [...changedColumn],
        mostSlid: Math.round(mostSlid),
        mostMounted,
        columns: new Set(edges.map(({ left }) => left)).size,
      };
    },
    [step, steps] as const,
  );

/**
 * Scrolls until the rows of half the tiles in the window have not come. Those rows come soon
 * after the other tiles' pictures.
 */
const scrollToLateRows = (page: Page) =>
  page.evaluate(async () => {
    const { fetch } = window;
    const rowsCome = Promise.withResolvers<null>();
    window.fetch = Object.assign(
      async (...request: Parameters<typeof fetch>) => {
        await rowsCome.promise;
        return await fetch(...request);
      },
      { preconnect: () => {} },
    );
    const isHalfLate = () => {
      const shown = [...document.querySelectorAll("[data-tile]")].filter((tile) => {
        const { top, bottom } = tile.getBoundingClientRect();
        return bottom > 0 && top < window.innerHeight;
      });
      const late = shown.filter((tile) => tile.querySelector('[data-slot="skeleton"]'));
      return late.length >= shown.length / 2;
    };
    while (!isHalfLate()) {
      window.scrollBy(0, 200);
      await new Promise(requestAnimationFrame);
    }
    window.fetch = fetch;
    const comeAfterPictures = () => {
      const isLoaded = [...document.querySelectorAll("img")].every(({ complete }) => complete);
      if (isLoaded) setTimeout(() => rowsCome.resolve(null), 200);
      else requestAnimationFrame(comeAfterPictures);
    };
    comeAfterPictures();
  });

type ItemList = {
  readonly url: string;
  readonly first: string;
  readonly last: string;
  readonly count: string;
  readonly allSelected: string;
  readonly idsRead: string;
  readonly rowsRead: string;
  readonly sortByPrice: (page: Page) => Promise<void>;
};

const COLLECTION: ItemList = {
  url: "collection",
  first: "Item 0000",
  last: "Item 1999",
  count: "2,000 items",
  allSelected: "2,000 selected · 2,000 items",
  idsRead: "/api/collection/ids",
  rowsRead: "/api/collection/rows",
  sortByPrice: async (page) => {
    await page.goto(`${server.href}collection?sort=price&order=asc`);
  },
};

const ORDER_PAGE: ItemList = {
  url: "orders/order-1",
  first: "Item 0 of order-1",
  last: "Item 999 of order-1",
  count: "Items (1000)",
  allSelected: "1,000 of 1,000 selected",
  idsRead: "/api/orders/order-1/items/ids",
  rowsRead: "/api/orders/order-1/items/rows",
  sortByPrice: async (page) => {
    await page.getByRole("columnheader", { name: "Price" }).getByRole("button").click();
    await page.getByRole("menuitem", { name: "Asc" }).click();
  },
};

async function openItems(
  browser: Browser,
  list: ItemList,
  view = "table",
  width = 1280,
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 800 } });
  page.setDefaultTimeout(10_000);
  await page.addInitScript((mode) => {
    const isMasonry = mode === "masonry";
    localStorage.setItem("collection:viewMode", JSON.stringify(isMasonry ? "gallery" : mode));
    localStorage.setItem("collection:galleryLayout", JSON.stringify(isMasonry ? mode : "square"));
  }, view);
  await page.goto(`${server.href}${list.url}`);
  await page.getByText(list.first, { exact: true }).first().waitFor();
  return page;
}

async function expectUndoInPlace(
  page: Page,
  deleteOne: string,
  counted: { readonly deleted: () => Promise<void>; readonly undone: () => Promise<void> },
): Promise<void> {
  const scrollY = () => page.evaluate(() => window.scrollY);
  await scrollTo(page, 40_000);
  await standStill(page);
  const { id, row } = await rowInView(page);
  const before = await placeOf(row);
  const top = await scrollY();
  await row.getByRole("button", { name: "Open menu" }).click();
  // Playwright's own click scrolls the page to the menu first in Firefox and WebKit.
  await page.getByRole("menuitem", { name: deleteOne }).dispatchEvent("click");
  await counted.deleted();
  await page.getByRole("button", { name: "Undo" }).waitFor();
  await standStill(page);
  expect({ rows: await row.count(), scrollY: await scrollY() }).toEqual({ rows: 0, scrollY: top });

  await page.keyboard.press("Control+z");
  await counted.undone();
  await standStill(page);
  const inView = await rowInView(page);
  expect(inView.id).toBe(id);
  const after = await placeOf(row);
  expect(Math.abs(after.y - before.y)).toBeLessThan(1);
  expect(await scrollY()).toBe(top);
  await page.close();
}
const firstShown = async (page: Page) => {
  const shown = await page.waitForFunction(() => {
    const orderAt = (x: number, y: number) => {
      const element = document
        .elementsFromPoint(x, y)
        .map((hit) => hit.closest("tr[data-row], .contents > *, [data-tile]"))
        .find(Boolean);
      const number = /(?:Order|Item) (\d+)/u.exec(element?.outerHTML ?? "")?.[1];
      return element && number !== undefined ? { element, number: Number(number) } : undefined;
    };
    for (let y = 1; y < window.innerHeight; y += 6) {
      const first = orderAt(60, y);
      if (first) {
        const { left, top, width } = first.element.getBoundingClientRect();
        const columns = Math.floor((window.innerWidth - left) / width);
        return { number: first.number, columns: Math.max(1, columns), top };
      }
    }
    return false;
  });
  return shown.jsonValue() as Promise<{ number: number; columns: number; top: number }>;
};

async function settle(page: Page, view: string): Promise<void> {
  if (view === "masonry") await settledTiles(page);
  await standStill(page);
}

const RELOADED_AT = [400, 900, 1200, 2000, 3500, 36_000];

async function expectSameAfterReload(
  open: () => Promise<Page>,
  count: string,
  view: string,
  depths = RELOADED_AT,
): Promise<void> {
  const landings = await Promise.all(
    depths.map(async (y) => {
      const page = await open();
      await scrollTo(page, y);
      await settle(page, view);
      const before = await firstShown(page);
      await page.reload();
      await page.getByText(count).waitFor();
      await settle(page, view);
      const after = await firstShown(page);
      await page.close();
      const rows = Math.abs(after.number - before.number) / before.columns;
      return { y, before, after, rows };
    }),
  );
  const most = view === "masonry" ? 0 : 1;
  expect(landings.filter(({ rows }) => rows > most)).toEqual([]);
  const moved = landings.filter(
    ({ before, after }) => after.number === before.number && Math.abs(after.top - before.top) > 5,
  );
  expect(moved).toEqual([]);
}

async function expectSameAfterBack(page: Page, count: string, view: string): Promise<void> {
  await scrollTo(page, 20_000);
  await settle(page, view);
  const before = await firstShown(page);
  await page
    .locator("[data-index] a[href*='/orders/'], [data-tile] a, [data-index] a, .contents a")
    .first()
    .dispatchEvent("click");
  await page.getByRole("heading", { name: /^(?:Order \d|One Item)/u }).waitFor();
  await page.evaluate(() => {
    window.forgetAnswers();
  });
  await page.goBack();
  await page.getByText(count).waitFor();
  await settle(page, view);
  const after = await firstShown(page);
  expect(after.number).toBe(before.number);
  expect(Math.abs(after.top - before.top)).toBeLessThan(10);
  await page.close();
}

async function expectEndAboveActionBar(page: Page): Promise<void> {
  const toEnd = async () => {
    for (let turn = 0; turn < 4; turn += 1) {
      await scrollTo(page, 10_000_000);
    }
  };
  const endOfList = () =>
    page.evaluate(() => {
      const shown = document.querySelectorAll("tr[data-row], .contents > *, [data-tile]");
      return Math.max(...[...shown].map((element) => element.getBoundingClientRect().bottom));
    });
  const roomBelow = () => page.evaluate(() => getComputedStyle(document.body).paddingBottom);
  const checkboxes = page.getByRole("checkbox", { name: /^Select (?!all)/u });

  await toEnd();
  expect(await roomBelow()).toBe("0px");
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
}

const VIEWS_AND_WIDTHS = ["table", "compact", "grid", "gallery", "masonry"].flatMap((view) =>
  [360, 768, 1280].map((width) => [view, width] as const),
);

describe.each<[string, BrowserType]>([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
])("a list loads as you scroll in %s", (_name, type) => {
  const test = testIn(type, 120_000);
  // In WebKit, 2 of 120 of these land a row off when other tests run beside them, and none of 120 did
  // alone.
  const inputTest = testIn(type, 120_000, { alone: type === webkit });

  test.each(["table", "compact", "grid", "gallery"])(
    "the %s view scrolls from the first Order to the last with no blank window",
    async (browser, view) => {
      const page = await openOrders(browser, view);
      expect(await blankWindows(page)).toBe(0);
      const last =
        view === "gallery" ? page.getByLabel(/Order 1999/u) : page.getByText("Order 1999");
      await last.first().waitFor();
      expect(await page.getByText("2,000 orders").count()).toBe(1);
      expect(await page.locator("[data-index]").count()).toBeLessThan(60);
      await page.close();
    },
  );

  test.each(["grid", "gallery", "masonry"])(
    "the %s view keeps its height and its Orders as a mouse wheel turns, with tiles a fraction of a pixel high",
    async (browser, view) => {
      const page = await openOrders(browser, view, "", 1024);
      await expectSteadyWheel(page);
      await page.close();
    },
  );

  describe.each<[string, number]>([
    ["Orders", 1280],
    ["Orders", 360],
    ["Collection", 1280],
    ["Collection", 360],
  ])("the masonry of %s at %i px", (place, width) => {
    const open = async (browser: Browser) => {
      const page = await (place === "Orders"
        ? openOrders(browser, "masonry", "", width)
        : openItems(browser, COLLECTION, "masonry", width));
      await page.waitForTimeout(700);
      return page;
    };
    const steady = { wrongGaps: [], changedColumn: [], mostSlid: 0 };

    test("has one gap everywhere and mounts a few tiles at a time, as pictures come late", async (browser) => {
      const page = await open(browser);
      await page.evaluate(() => {
        window.addEventListener("error", ({ message }) => {
          document.body.dataset["error"] = message;
        });
      });
      const down = await scrollMasonry(page, 80, 100);
      expect(down).toMatchObject(steady);
      expect(down.mostMounted).toBeLessThanOrEqual(down.columns + 2);
      expect(await scrollMasonry(page, -80, 60)).toMatchObject(steady);
      expect(await page.evaluate(() => document.body.dataset["error"])).toBeUndefined();
      await page.close();
    });

    test("Back finds every tile at the same pixel", async (browser) => {
      const page = await open(browser);
      await scrollTo(page, 12_000);
      await scrollMasonry(page, 80, 20);
      await scrollToLateRows(page);
      const before = await settledTiles(page);
      expect(before.length).toBeGreaterThan(1);
      expect(columnsWithHoles(before, 800)).toEqual([]);
      // A real click first scrolls a tile that is partly out of the window into it.
      await page.locator(`[data-tile="${before[0]?.id}"] a`).dispatchEvent("click");
      await page.waitForFunction(() => document.querySelector("[data-tile]") === null);
      await page.goBack();
      await page.locator("[data-tile]").first().waitFor();
      expect(await settledTiles(page)).toEqual(before);
      await page.close();
    });

    test("Tab goes through the tiles in the list's order", async (browser) => {
      const page = await open(browser);
      await page.locator("[data-tile] a").first().focus();
      const reached: number[] = [];
      for (let press = 0; press < 90; press += 1) {
        const index = await page.evaluate(
          () => document.activeElement?.closest<HTMLElement>("[data-tile]")?.dataset["index"],
        );
        if (index === undefined) throw new Error(`Tab ${press} left the tiles`);
        if (Number(index) !== reached.at(-1)) reached.push(Number(index));
        await page.keyboard.press("Tab");
        await page.waitForTimeout(30);
      }
      expect(reached).toEqual(Array.from({ length: reached.length }, (_, index) => index));
      expect(reached.length).toBeGreaterThan(10);
      await page.close();
    });

    test("holds its columns still while it scrolls up from a place no scroll has shown", async (browser) => {
      const page = await open(browser);
      await scrollTo(page, 60_000);
      await page.waitForTimeout(400);
      expect(await scrollMasonry(page, -80, 100)).toMatchObject(steady);
      await page.close();
    });
  });

  test("End shows the last Order and Home the first, past rows no scroll has shown", async (browser) => {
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

  test("an open edit survives a long scroll, and its save reads one id list and the mounted rows", async (browser) => {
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
      .flatMap((request) => new URL(request.slice(4), server.href).searchParams.getAll("ids"));
    expect(rowsRead).toHaveLength(await page.locator("tbody[data-index]").count());
    await page.close();
  });

  test("an open popover and the fee typed in it survive a long scroll", async (browser) => {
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
    expect(await total.textContent()).toBe(`$${withFee.toFixed(2)}`);
    await page.close();
  });

  test("Back finds the same row at the same place, still expanded, without a request", async (browser) => {
    const page = await openOrders(browser);
    await scrollTo(page, 40_000);
    const { id, row } = await rowInView(page);
    await row.getByRole("button", { name: "Expand row" }).click();
    const item = page.getByText(`Item 0 of ${id}`);
    await item.waitFor();
    await page.waitForTimeout(300);
    const before = await placeOf(row);

    await row.getByRole("link").first().click();
    await page.getByRole("heading", { name: /^Order \d/u }).waitFor();
    const start = await requestCount(page);
    await page.goBack();
    await item.waitFor();
    await page.waitForTimeout(300);
    expect(await placeOf(row)).toEqual(before);
    expect(await requestsAfter(page, start)).toEqual([]);

    await page.goForward();
    await page.getByRole("heading", { name: /^Order \d/u }).waitFor();
    await page.goBack();
    await item.waitFor();
    await page.waitForTimeout(300);
    expect(await placeOf(row)).toEqual(before);
    await page.close();
  });

  test.each(VIEWS_AND_WIDTHS)(
    "a reload of the %s view at %d px shows the same row at any depth",
    async (browser, view, width) => {
      await expectSameAfterReload(() => openOrders(browser, view, "", width), "2,000 orders", view);
    },
  );

  test.each(["table", "grid", "gallery", "masonry"])(
    "a reload of the %s view whose stylesheet comes after the list shows the same row",
    async (browser, view) => {
      const landings = await Promise.all(
        [400, 900].map(async (y) => {
          const page = await openOrders(browser, view);
          await scrollTo(page, y);
          await settle(page, view);
          const before = await firstShown(page);
          await page.route("**/*.css", async (route) => {
            await Bun.sleep(1500);
            await route.continue();
          });
          await page.reload();
          await page.getByText("2,000 orders").waitFor();
          await settle(page, view);
          const after = await firstShown(page);
          await page.close();
          return { before, after };
        }),
      );
      for (const { before, after } of landings) {
        expect(after.number).toBe(before.number);
        expect(Math.abs(after.top - before.top)).toBeLessThan(5);
      }
    },
  );

  test.each(["table", "grid", "gallery", "masonry"])(
    "a reload of the %s view whose list got shorter ends at its last Order",
    async (browser, view) => {
      const ends = await Promise.all(
        [1, 30].map(async (count) => {
          const page = await openOrders(browser, view, "", 360);
          await scrollTo(page, 36_000);
          await page.addInitScript((orderCount) => {
            window.orderCount = orderCount;
          }, count);
          await page.reload();
          await page.getByText(count === 1 ? "1 order" : "30 orders", { exact: true }).waitFor();
          await standStill(page);
          const end = await page.evaluate(() => {
            const shown = [
              ...document.querySelectorAll("tr[data-row], .contents > *, [data-tile]"),
            ];
            const last = shown.at(-1)?.getBoundingClientRect();
            const { scrollHeight } = document.documentElement;
            return {
              below: scrollHeight - window.innerHeight - window.scrollY,
              isLastShown: last !== undefined && last.top < window.innerHeight && last.bottom > 0,
            };
          });
          await page.close();
          return end;
        }),
      );
      for (const { below, isLastShown } of ends) {
        expect(below).toBeLessThan(2);
        expect(isLastShown).toBe(true);
      }
    },
  );

  test("a window that gets narrower while a reload loads the list keeps its place in pixels", async (browser) => {
    const page = await openOrders(browser, "gallery");
    await scrollTo(page, 36_000);
    await page.addInitScript(() => {
      window.latency = 1500;
    });
    await page.reload();
    await page.waitForFunction(() => window.scrollY > 0);
    await page.setViewportSize({ width: 360, height: 800 });
    await page.getByText("2,000 orders").waitFor();
    await standStill(page);
    await firstShown(page);
    expect(Math.abs((await page.evaluate(() => window.scrollY)) - 36_000)).toBeLessThan(10);
    await page.close();
  });

  test.each(["table", "grid", "gallery", "masonry"])(
    "Back to the %s view finds the same row after its answers are forgotten",
    async (browser, view) => {
      await expectSameAfterBack(await openOrders(browser, view), "2,000 orders", view);
    },
  );

  const INPUTS: readonly ((page: Page) => Promise<void>)[] = [
    (page) => page.mouse.wheel(0, -60),
    (page) => page.mouse.click(5, 400),
    (page) => page.keyboard.press("Shift"),
    (page) =>
      page.evaluate(() => {
        window.dispatchEvent(new Event("touchstart"));
      }),
  ];

  inputTest.each(VIEWS_AND_WIDTHS)(
    "a wheel turn, press, key or touch while a reload loads the %s view at %d px keeps the collector's place",
    async (browser, view, width) => {
      const moves = await Promise.all(
        INPUTS.map(async (act) => {
          const page = await openOrders(browser, view, "", width);
          await scrollTo(page, 36_000);
          await page.addInitScript(() => {
            window.latency = 1500;
          });
          await page.reload();
          await page.waitForFunction(() => window.scrollY > 0);
          await page.mouse.move(5, 400);
          await act(page);
          await page.waitForTimeout(200);
          const own = await page.evaluate(() => window.scrollY);
          await page.getByText("2,000 orders").waitFor();
          await standStill(page);
          const kept = await page.evaluate(() => window.scrollY);
          await page.close();
          return Math.round(kept - own);
        }),
      );
      expect(moves.filter((move) => Math.abs(move) > 10)).toEqual([]);
    },
  );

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
    async (browser, view, width) => {
      await expectEndAboveActionBar(await openOrders(browser, view, "", width));
    },
  );

  test("Select all takes every match, and a search starts at its first match", async (browser) => {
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

  test("Undo puts an item back at its place on an Order's own page, and the page stands still", async (browser) => {
    const page = await openItems(browser, ORDER_PAGE);
    await expectUndoInPlace(page, "Remove item", {
      deleted: () => page.getByText("Items (999)").waitFor(),
      undone: () => page.getByText("Items (1000)").waitFor(),
    });
  });

  describe.each([
    ["Orders", "orders", "Order 0000", "Delete order", "Delete Orders", "orders"],
    ["Collection", "collection", "Item 0000", "Delete item", "Delete", "items"],
  ])("Undo in %s", (_place, url, first, deleteOne, deleteAll, noun) => {
    const open = async (browser: Browser) => {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      page.setDefaultTimeout(10_000);
      await page.addInitScript((list) => localStorage.setItem(`${list}:viewMode`, '"table"'), url);
      await page.goto(`${server.href}${url}`);
      await page.getByText(first).first().waitFor();
      return page;
    };
    const counts = (page: Page, count: string) =>
      page.getByText(`${count} ${noun}`, { exact: true }).and(page.locator("main p")).waitFor();

    test("puts a deleted row back at its place, and the page stands still", async (browser) => {
      const page = await open(browser);
      await expectUndoInPlace(page, deleteOne, {
        deleted: () => counts(page, "1,999"),
        undone: () => counts(page, "2,000"),
      });
    });

    test("brings back all 2,000 rows of Select all, down to the last", async (browser) => {
      const page = await open(browser);
      await page.getByRole("checkbox", { name: "Select all" }).click();
      await page.getByRole("toolbar").getByRole("button", { name: deleteAll }).click();
      await counts(page, "0");
      await page.getByText("Moved to Trash").waitFor();
      await page.keyboard.press("Control+z");
      await counts(page, "2,000");
      await page.getByText(first).first().waitFor();
      await page.keyboard.press("End");
      await page.getByText(first.replace("0000", "1999")).first().waitFor();
      await page.close();
    });
  });

  test("Tab moves through rows that mount as it goes", async (browser) => {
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

  test("a pinned column stays put and a resized one keeps its width far down the list", async (browser) => {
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

  test("a rename that moves its row leaves the page in place, the focus on the row and another row's open editor", async (browser) => {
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
    async (browser, view) => {
      const page = await openOrders(browser, view, "?sort=title&order=asc");
      await scrollTo(page, 6000);
      await settledTiles(page);
      await standStill(page);
      const editButton = (title: string) =>
        page
          .getByRole("checkbox", { name: `Select ${title}`, exact: true })
          .locator("xpath=following::button[contains(., 'Edit order')][1]");
      const names = await page.evaluate(() =>
        [...document.querySelectorAll("[role=checkbox][aria-label^='Select Order']")]
          .filter((box) => {
            const buttons = [
              ...(box.closest(".contents > *, [data-tile]")?.querySelectorAll("button") ?? []),
            ];
            const edit = buttons.find((button) => button.textContent.includes("Edit order"));
            const bottom = edit?.getBoundingClientRect().bottom ?? Infinity;
            return box.getBoundingClientRect().top > 0 && bottom < window.innerHeight;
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

  describe.each<[string, ItemList, readonly string[]]>([
    ["the Collection page", COLLECTION, ["table", "compact", "grid", "gallery", "masonry"]],
    ["an Order's own page", ORDER_PAGE, ["table"]],
  ])("on %s", (_place, list, views) => {
    test.each(views.flatMap((view) => [360, 1280].map((width) => [view, width] as const)))(
      "a reload of the %s view at %d px shows the same row at any depth",
      async (browser, view, width) => {
        await expectSameAfterReload(
          () => openItems(browser, list, view, width),
          list.count,
          view,
          [400, 1200, 3500, 36_000],
        );
      },
    );

    test.each(views)(
      "the end of the %s view at 360 px scrolls above the action bar",
      async (browser, view) => {
        await expectEndAboveActionBar(await openItems(browser, list, view, 360));
      },
    );

    test.each(views)(
      "Back to the %s view finds the same row after its answers are forgotten",
      async (browser, view) => {
        await expectSameAfterBack(await openItems(browser, list, view), list.count, view);
      },
    );
  });

  test.each<[string, ItemList, string]>([
    ["the Collection table", COLLECTION, "table"],
    ["the compact Collection table", COLLECTION, "compact"],
    ["the Collection grid", COLLECTION, "grid"],
    ["the Collection gallery", COLLECTION, "gallery"],
    ["an Order's own page", ORDER_PAGE, "table"],
  ])(
    "%s scrolls from the first item to the last with no blank window",
    async (browser, _place, list, view) => {
      const page = await openItems(browser, list, view);
      expect(await blankWindows(page)).toBe(0);
      const last =
        view === "gallery"
          ? page.getByLabel(new RegExp(list.last, "u"))
          : page.getByText(list.last);
      await last.first().waitFor();
      expect(await page.locator("body").textContent()).toContain(list.count);
      expect(await page.locator("[data-index]").count()).toBeLessThan(60);
      await page.close();
    },
  );

  test.each(["grid", "gallery", "masonry"])(
    "the Collection's %s view keeps its height and its items as a mouse wheel turns, with tiles a fraction of a pixel high",
    async (browser, view) => {
      const page = await openItems(browser, COLLECTION, view, 1024);
      await expectSteadyWheel(page);
      await page.close();
    },
  );

  describe.each<[string, ItemList]>([
    ["the Collection page", COLLECTION],
    ["an Order's own page", ORDER_PAGE],
  ])("on %s", (_place, list) => {
    const price = (row: Locator) => row.getByRole("button", { name: /edit Price/u });

    test("End shows the last item and Home the first", async (browser) => {
      const page = await openItems(browser, list);
      await page.keyboard.press("End");
      await page.getByText(list.last).first().waitFor();
      await page.waitForTimeout(500);
      expect(await page.getByText(list.last).first().isVisible()).toBe(true);
      await page.keyboard.press("Home");
      await page.waitForFunction(() => window.scrollY === 0);
      await page.close();
    });

    test("an open edit survives a long scroll, and its save reads one id list and the mounted rows", async (browser) => {
      const page = await openItems(browser, list);
      await scrollTo(page, 20_000);
      const { row } = await rowInView(page);
      await price(row).click();
      const input = page.getByRole("textbox", { name: "Price" });
      await input.fill("7.77");
      await scrollTo(page, 3000);
      await scrollTo(page, 20_000);
      expect(await input.evaluate((element) => element === document.activeElement)).toBe(true);

      const start = await requestCount(page);
      await input.press("Enter");
      await page.waitForFunction(
        ({ from, rowsRead }) =>
          window.requests.slice(from).some((request) => request.includes(rowsRead)),
        { from: start, rowsRead: list.rowsRead },
      );
      await page.waitForTimeout(300);
      expect(await price(row).textContent()).toBe("$7.77");
      const made = await requestsAfter(page, start);
      expect(made.filter((request) => request.startsWith("PUT "))).toHaveLength(1);
      expect(made.filter((request) => request.includes(list.idsRead))).toHaveLength(1);
      const rowsRead = made
        .filter((request) => request.includes(list.rowsRead))
        .flatMap((request) => new URL(request.slice(4), server.href).searchParams.getAll("ids"));
      expect(rowsRead).toHaveLength(await page.locator("tbody[data-index]").count());
      await page.close();
    });

    test("a price that moves its row in the sort leaves the page in place and the row its element", async (browser) => {
      const page = await openItems(browser, list);
      await list.sortByPrice(page);
      await page.getByText(list.first, { exact: true }).first().waitFor();
      await scrollTo(page, 20_000);
      const { id, row } = await rowInView(page);
      const mounted = await row.elementHandle();
      await price(row).click();
      const scrolledTo = await page.evaluate(() => window.scrollY);
      const input = page.getByRole("textbox", { name: "Price" });
      await input.fill("0.02");
      await input.press("Enter");
      await page.waitForFunction((moved) => {
        const element = document.querySelector(`tr[data-row="${moved}"]`);
        return Number(element?.getAttribute("aria-rowindex")) < 5;
      }, id);
      await page.waitForTimeout(300);
      const moved = (await page.evaluate(() => window.scrollY)) - scrolledTo;
      expect(Math.abs(moved)).toBeLessThan(3);
      expect(await row.evaluate((element, was) => element === was, mounted)).toBe(true);
      await page.close();
    });

    test("Back finds the same row at the same place in the same sort, without a request", async (browser) => {
      const page = await openItems(browser, list);
      await list.sortByPrice(page);
      await page.getByText(list.first, { exact: true }).first().waitFor();
      await scrollTo(page, 20_000);
      const { row } = await rowInView(page);
      const before = await placeOf(row);
      await row.getByRole("link").first().click();
      await page.getByText("One Item").waitFor();
      const start = await requestCount(page);
      await page.goBack();
      await row.waitFor();
      await page.waitForTimeout(300);
      expect(await placeOf(row)).toEqual(before);
      expect(await requestsAfter(page, start)).toEqual([]);
      await page.close();
    });

    test("Select all takes every item", async (browser) => {
      const page = await openItems(browser, list);
      await page.getByRole("checkbox", { name: "Select all" }).click();
      await page.waitForFunction(
        (text) => document.body.textContent?.includes(text),
        list.allSelected,
      );
      await scrollTo(page, 20_000);
      const { row } = await rowInView(page);
      expect(await row.getByRole("checkbox", { name: "Select row" }).isChecked()).toBe(true);
      await page.close();
    });
  });

  test("an Order of 3 items keeps every part of its page in place as the items load", async (browser) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      window.latency = 150;
    });
    await page.goto(`${server.href}orders/order-2`);
    await page.getByRole("heading", { name: "Order 0002" }).waitFor();
    const places = () =>
      page.evaluate(() => ({
        page: document.documentElement.scrollHeight,
        table: document.querySelector("table")?.getBoundingClientRect().top,
      }));
    const loading = await places();
    await page.getByText("Item 2 of order-2").waitFor();
    await page.waitForTimeout(500);
    expect(await places()).toEqual(loading);
    await page.close();
  });
});
