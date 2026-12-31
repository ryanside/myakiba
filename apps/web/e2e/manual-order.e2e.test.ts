import { afterAll, beforeAll, describe, expect, setDefaultTimeout } from "bun:test";
import { chromium, firefox, webkit } from "playwright";
import type { Browser, BrowserType, CDPSession, Locator, Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

setDefaultTimeout(60_000);

let server: Awaited<ReturnType<typeof serveHarness>>;
beforeAll(async () => {
  server = await serveHarness("ordered-list");
});
afterAll(() => server.stop());

type List = {
  readonly path: string;
  readonly view: string;
  readonly title: string;
  readonly id: string;
  readonly ids: string;
  readonly order: string;
};

const ordersIn = (view: string): List => ({
  path: "orders",
  view,
  title: "Order 0000",
  id: "order-0",
  ids: "/api/orders/ids?sort=manual",
  order: "/api/orders/order",
});
const collectionIn = (view: string): List => ({
  path: "collection",
  view,
  title: "Item 0000",
  id: "co-0",
  ids: "/api/collection/ids?sort=manual",
  order: "/api/collection/order",
});
const ORDER_PAGE: List = {
  path: "orders/order-1",
  view: "table",
  title: "Item 0 of order-1",
  id: "order-1-item-0",
  ids: "/api/orders/order-1/items/ids?sort=manual",
  order: "/api/orders/order-1/items/order",
};

const EVERY_LIST: [string, List][] = [
  ["the Orders table", ordersIn("table")],
  ["the compact Orders table", ordersIn("compact")],
  ["the Orders grid", ordersIn("grid")],
  ["the Orders gallery", ordersIn("gallery")],
  ["the Collection table", collectionIn("table")],
  ["the Collection grid", collectionIn("grid")],
  ["the Collection gallery", collectionIn("gallery")],
  ["an Order's own page", ORDER_PAGE],
];

const handle = (page: Page, title: string) =>
  page.getByRole("button", { name: `Reorder ${title}`, exact: true });

async function open(
  browser: Browser,
  { path, view, title }: List,
  { width = 1280, tileWidth = 160, titleEnd = "" } = {},
): Promise<Page> {
  const page = await browser.newPage({ viewport: { width, height: 800 }, hasTouch: width < 500 });
  page.setDefaultTimeout(10_000);
  await page.addInitScript(
    ([mode, cardWidth, end]) => {
      window.titleEnd = end;
      for (const list of ["orders", "collection"]) {
        localStorage.setItem(`${list}:viewMode`, JSON.stringify(mode));
        localStorage.setItem(`${list}:cardWidth`, String(cardWidth));
      }
    },
    [view, tileWidth, titleEnd] as const,
  );
  await page.goto(`${server.href}${path}`);
  await handle(page, title + titleEnd).waitFor();
  return page;
}

const centreOf = async (page: Page, title: string) => {
  const box = await handle(page, title).boundingBox();
  if (!box) throw new Error(`${title} has no handle`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

const rowAt = (page: Page, point: { readonly x: number; readonly y: number }) =>
  page.evaluate(
    ({ x, y }) =>
      [...document.querySelectorAll<HTMLElement>("tr[data-row], [data-tile]")].flatMap((row) => {
        const { left, right, top, bottom } = row.getBoundingClientRect();
        const isThere = left <= x && x <= right && top <= y && y <= bottom;
        return isThere ? [row.dataset["row"] ?? row.dataset["tile"] ?? ""] : [];
      })[0],
    point,
  );

const columnWidths = (page: Page, { id }: List) =>
  page.locator(`tr[data-row="${id}"]`).evaluate((row) => {
    const table = row.closest("table");
    const frame = row.closest("[data-slot=scroll-area]");
    if (!table || !frame) throw new Error("The row is in no table");
    const widthOf = (element: Element) => element.getBoundingClientRect().width;
    return {
      table: widthOf(table),
      frame: widthOf(frame),
      columns: Object.fromEntries(
        [...table.querySelectorAll<HTMLElement>(":scope > thead th")].map((header) => [
          header.dataset["col"] ?? "",
          widthOf(header),
        ]),
      ),
    };
  });

const savedIds = (page: Page, { ids }: List): Promise<readonly string[]> =>
  page.evaluate(async (url) => {
    const response = await fetch(url);
    const list = (await response.json()) as { readonly ids: readonly string[] };
    return list.ids;
  }, ids);
const movesSent = (page: Page, { order }: List) =>
  page.evaluate(
    (path) => window.requests.filter((request) => request === `PUT ${path}`).length,
    order,
  );
const moveSaved = (page: Page, { order }: List) =>
  page.waitForFunction((path) => window.requests.includes(`PUT ${path}`), order);

async function labelOffBy(
  page: Page,
  label: Locator,
  pointer: { readonly x: number; readonly y: number },
): Promise<number> {
  const windowWidth = page.viewportSize()?.width ?? 0;
  let offBy = Infinity;
  for (let look = 0; look < 20 && offBy > 1; look += 1) {
    if (look > 0) await page.waitForTimeout(50);
    const box = await label.boundingBox();
    if (!box) throw new Error("The drag has no label");
    const left = Math.max(8, Math.min(pointer.x - box.width / 2, windowWidth - 8 - box.width));
    offBy = Math.max(Math.abs(box.x - left), Math.abs(box.y + box.height / 2 - pointer.y));
  }
  return offBy;
}

async function rowInView(page: Page, x: number) {
  for (const y of [400, 440]) {
    const id = await rowAt(page, { x, y });
    if (id !== undefined) return { id, y } as const;
  }
  throw new Error("No row is in view");
}

const roomForTitle = (page: Page, { id, title }: List): Promise<number> =>
  page
    .locator(`tr[data-row="${id}"]`)
    .getByText(title, { exact: true })
    .evaluate((element) => {
      element.textContent = "A long title ".repeat(50);
      return element.clientWidth;
    });

const cutLabels = (page: Page, id: string): Promise<readonly string[]> =>
  page.locator(`tr[data-row="${id}"]`).evaluate((row) => {
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT);
    const cut: string[] = [];
    while (texts.nextNode()) {
      const text = document.createRange();
      text.selectNodeContents(texts.currentNode);
      const { right } = text.getBoundingClientRect();
      for (let box = texts.currentNode.parentElement; box && box !== row; box = box.parentElement) {
        const { overflowX, textOverflow } = getComputedStyle(box);
        if (textOverflow === "ellipsis" || box.clientWidth <= 1) break;
        if (overflowX === "visible" || right <= box.getBoundingClientRect().right + 1) continue;
        cut.push(text.toString());
        break;
      }
    }
    return cut;
  });

const shownIds = (page: Page): Promise<readonly string[]> =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("tbody tr[data-row], [data-tile]")].map(
      (row) => row.dataset["row"] ?? row.dataset["tile"] ?? "",
    ),
  );

async function scrollUnderDrag(page: Page, distance: number, x: number): Promise<number> {
  let blanks = 0;
  for (let look = 0; look < 200; look += 1) {
    const scrolled = await page.evaluate(() => window.scrollY);
    if (scrolled > distance) return blanks;
    const rows = await Promise.all([400, 440].map((y) => rowAt(page, { x, y })));
    if (scrolled > 800 && rows.every((row) => row === undefined)) blanks += 1;
    await page.waitForTimeout(50);
  }
  throw new Error("The page did not scroll under the drag");
}

async function expectMovedTo(page: Page, list: List, anchor: string): Promise<void> {
  await moveSaved(page, list);
  await page.waitForTimeout(300);
  const saved = await savedIds(page, list);
  expect(saved[saved.indexOf(anchor) + 1]).toBe(list.id);
  const shown = await shownIds(page);
  expect(shown[shown.indexOf(anchor) + 1]).toBe(list.id);
  expect(await movesSent(page, list)).toBe(1);
}

describe.each<[string, BrowserType]>([
  ["Chromium", chromium],
  ["Firefox", firefox],
  ["WebKit", webkit],
])("in %s", (_name, type) => {
  const test = testIn(type, 60_000);

  test.each<[string, List]>(EVERY_LIST)(
    "a mouse drags the first row of %s far past the first screen",
    async (browser, _place, list) => {
      const page = await open(browser, list);
      const { x, y } = await centreOf(page, list.title);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 20, { steps: 4 });
      await page.mouse.move(x, 795, { steps: 10 });
      expect(await scrollUnderDrag(page, 4000, x)).toBe(0);
      await page.mouse.move(x, 400, { steps: 4 });
      await page.waitForTimeout(300);
      const scrolledTo = await page.evaluate(() => window.scrollY);
      const anchor = await rowInView(page, x);
      await page.mouse.move(x, anchor.y);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolledTo);
      await page.mouse.up();
      await expectMovedTo(page, list, anchor.id);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolledTo);
      await page.close();
    },
  );

  test.each<[string, List]>([
    ["the Orders table", ordersIn("table")],
    ["the Collection gallery", collectionIn("gallery")],
    ["an Order's own page", ORDER_PAGE],
  ])(
    "a drag while a reload loads %s scrolls on from where it is",
    async (browser, _place, list) => {
      const page = await open(browser, list);
      await page.evaluate(() => window.scrollTo(0, 3000));
      await page.waitForTimeout(300);
      await page.addInitScript(() => {
        window.latency = 400;
      });
      await page.reload();
      await page.waitForFunction(() => window.scrollY > 2500);
      const inView = await page.waitForFunction(() => {
        for (const button of document.querySelectorAll('button[aria-label^="Reorder "]')) {
          const { x, y, width, height } = button.getBoundingClientRect();
          if (y > 150 && y < 650) return { x: x + width / 2, y: y + height / 2 };
        }
        return null;
      });
      const start = await inView.jsonValue();
      if (!start) throw new Error("No handle is in view");
      const from = await page.evaluate(() => window.scrollY);
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      await page.mouse.move(start.x, start.y + 20, { steps: 4 });
      await page.mouse.move(start.x, 795, { steps: 10 });
      let last = from;
      while (last < from + 1500) {
        await page.waitForTimeout(50);
        const now = await page.evaluate(() => window.scrollY);
        expect(now).toBeGreaterThanOrEqual(last);
        last = now;
      }
      await page.mouse.move(start.x, 400, { steps: 4 });
      await page.waitForTimeout(900);
      const scrolledTo = await page.evaluate(() => window.scrollY);
      expect(scrolledTo).toBeGreaterThanOrEqual(last);
      await page.mouse.up();
      await moveSaved(page, list);
      await page.waitForTimeout(1000);
      expect(await page.evaluate(() => window.scrollY)).toBe(scrolledTo);
      await page.close();
    },
  );

  test.each<[string, List]>([
    ["Orders cards", ordersIn("grid")],
    ["the Orders gallery", ordersIn("gallery")],
    ["Collection cards", collectionIn("grid")],
    ["the Collection gallery", collectionIn("gallery")],
  ])(
    "in one column of %s the drop line lies between the two tiles",
    async (browser, _place, list) => {
      const page = await open(browser, list, { width: 360, tileWidth: 280 });
      await page.setViewportSize({ width: 360, height: 2400 });
      const tiles = () =>
        page.locator("[data-tile]").evaluateAll((elements) =>
          elements.slice(0, 3).map((element) => {
            const { top, bottom, width } = element.getBoundingClientRect();
            return { top, bottom, width };
          }),
        );
      for (const [from, over, above] of [
        [0, 1, 1],
        [2, 1, 0],
      ] as const) {
        const { x, y } = await centreOf(page, list.title.replace("0000", `000${from}`));
        const before = await tiles();
        const target = before[over];
        if (!target) throw new Error("The tile to drop on is not shown");
        await page.mouse.move(x, y);
        await page.mouse.down();
        await page.mouse.move(x, (target.top + target.bottom) / 2, { steps: 6 });
        const indicator = page.locator("[data-tile] > [aria-hidden].bg-primary");
        await indicator.waitFor();
        const line = await indicator.boundingBox();
        const shown = await tiles();
        const [upper, lower] = [shown[above], shown[above + 1]];
        if (!line || !upper || !lower) throw new Error("The line or a tile beside it is not shown");
        expect(line.width).toBeGreaterThan(upper.width / 2);
        expect(line.y + line.height / 2).toBeCloseTo((upper.bottom + lower.top) / 2, 0);
        await page.keyboard.press("Escape");
        await page.mouse.up();
      }
      await page.close();
    },
  );

  test.each<[string, List]>(EVERY_LIST)(
    "at 360 px the whole label of a drag of %s stays on screen, by the pointer",
    async (browser, _place, list) => {
      const titleEnd = " Laboratory Member Ver.";
      const page = await open(browser, list, { width: 360, titleEnd });
      const title = list.title + titleEnd;
      await handle(page, title).scrollIntoViewIfNeeded();
      const { x, y } = await centreOf(page, title);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x, y + 20, { steps: 4 });
      const label = page.locator("[aria-hidden].bg-popover", { hasText: title });
      for (const pointer of [2, x, 180, 358]) {
        await page.mouse.move(pointer, 400, { steps: 4 });
        expect(await labelOffBy(page, label, { x: pointer, y: 400 })).toBeLessThanOrEqual(1);
      }
      await page.keyboard.press("Escape");
      await page.mouse.up();
      await page.close();
    },
  );

  test("the label stays by a pointer that moves on before the page draws the label", async (browser) => {
    const list = ordersIn("table");
    const page = await open(browser, list, { width: 360 });
    await handle(page, list.title).scrollIntoViewIfNeeded();
    const { x, y } = await centreOf(page, list.title);
    await page.mouse.move(x, y);
    await handle(page, list.title).evaluate(
      (element, { clientX, clientY }) => {
        const at = (event: string, movedBy: number) =>
          new MouseEvent(event, { bubbles: true, clientX, clientY: clientY + movedBy });
        element.dispatchEvent(at("mousedown", 0));
        document.dispatchEvent(at("mousemove", 10));
        document.dispatchEvent(at("mousemove", 25));
      },
      { clientX: x, clientY: y },
    );
    const label = page.locator("[aria-hidden].bg-popover", { hasText: list.title });
    await label.waitFor();
    await page.mouse.move(180, 400, { steps: 4 });
    expect(await labelOffBy(page, label, { x: 180, y: 400 })).toBeLessThanOrEqual(1);
    await page.keyboard.press("Escape");
    await page.close();
  });

  test.each<[string, List, string, number]>([
    ["the Orders table", ordersIn("table"), "ArrowDown", 25],
    ["the Collection gallery", collectionIn("gallery"), "ArrowRight", 3],
    ["an Order's own page", ORDER_PAGE, "ArrowDown", 25],
  ])("the arrow keys move the first row of %s", async (browser, _place, list, key, presses) => {
    const page = await open(browser, list);
    const before = await savedIds(page, list);
    await handle(page, list.title).focus();
    await page.keyboard.press("Space");
    for (let press = 0; press < presses; press += 1) {
      await page.waitForTimeout(80);
      await page.keyboard.press(key);
    }
    await page.waitForTimeout(80);
    await page.keyboard.press("Space");
    await expectMovedTo(page, list, before[presses] ?? "");
    const moved = handle(page, list.title);
    expect(await moved.evaluate((element) => element === document.activeElement)).toBe(true);
    const place = await centreOf(page, list.title);
    expect(place.y).toBeGreaterThan(0);
    expect(place.y).toBeLessThan(800);
    await page.close();
  });

  test.each<[string, List, number]>([
    ["Orders", ordersIn("table"), 108],
    ["Collection", collectionIn("table"), 196],
    ["an Order's items", ORDER_PAGE, 271],
  ])(
    "%s keeps the room titles had without handles, the row menu in view and every label whole in a 992 px table",
    async (browser, _list, list, titleRoom) => {
      const page = await open(browser, list);
      const table = page.locator("[data-slot=scroll-area]", { has: handle(page, list.title) });
      await table.evaluate((element) => {
        element.style.width = "992px";
      });
      const row = page.locator(`tr[data-row="${list.id}"]`);
      const menu = await row.getByRole("button", { name: "Open menu" }).boundingBox();
      const box = await table.boundingBox();
      if (!menu || !box) throw new Error("The row has no menu");
      expect(menu.x + menu.width).toBeLessThanOrEqual(box.x + box.width);
      const widths = await columnWidths(page, list);
      expect(widths.table).toBeLessThanOrEqual(widths.frame);
      expect(await cutLabels(page, "head")).toEqual([]);
      expect(await cutLabels(page, list.id)).toEqual([]);
      expect(await roomForTitle(page, list)).toBeGreaterThanOrEqual(titleRoom);
      await page.close();
    },
  );

  test.each<[string, List, readonly string[]]>([
    ["the Orders table", ordersIn("table"), ["Expand row", "Edit order"]],
    ["the compact Orders table", ordersIn("compact"), ["Expand row", "Edit order"]],
    ["the Collection table", collectionIn("table"), ["Edit item"]],
    ["the compact Collection table", collectionIn("compact"), ["Edit item"]],
    ["an Order's own page", ORDER_PAGE, ["Edit item"]],
  ])(
    "every pixel across the row buttons of %s answers when no column is stretched",
    async (browser, _place, list, names) => {
      const page = await open(browser, list, { width: 900 });
      const row = page.locator(`tr[data-row="${list.id}"]`);
      for (const name of [`Reorder ${list.title}`, ...names, "Open menu"]) {
        const button = row.getByRole("button", { name, exact: true });
        await button.scrollIntoViewIfNeeded();
        const covered = await button.evaluate((element) => {
          const { left, width, top, height } = element.getBoundingClientRect();
          return Array.from({ length: width - 1 }, (_, index) => index + 1).filter(
            (x) => !element.contains(document.elementFromPoint(left + x, top + height / 2)),
          );
        });
        expect({ name, covered }).toEqual({ name, covered: [] });
      }
      await page.close();
    },
  );

  test.each<[string, List, readonly string[]]>([
    ["the Orders table", ordersIn("table"), ["select", "drag", "expand", "actions"]],
    ["the compact Orders table", ordersIn("compact"), ["select", "drag", "expand", "actions"]],
    ["the Collection table", collectionIn("table"), ["select", "drag", "actions"]],
    ["the compact Collection table", collectionIn("compact"), ["select", "drag", "actions"]],
    ["an Order's own page", ORDER_PAGE, ["select", "drag", "actions"]],
  ])(
    "a wide window widens only the content columns of %s, each by the same share",
    async (browser, _place, list, controls) => {
      const page = await open(browser, list, { width: 700 });
      const narrow = await columnWidths(page, list);
      await page.setViewportSize({ width: 1920, height: 800 });
      const wide = await columnWidths(page, list);
      expect(wide.table).toBeGreaterThan(narrow.table);
      expect(wide.table).toBeCloseTo(wide.frame, 0);
      const content = Object.keys(narrow.columns).filter((id) => !controls.includes(id));
      for (const id of controls)
        expect(wide.columns[id], id).toBeCloseTo(narrow.columns[id] ?? 0, 0);
      const shares = content.map((id) => (wide.columns[id] ?? 0) / (narrow.columns[id] ?? 0));
      expect(Math.min(...shares)).toBeGreaterThan(1);
      expect(Math.max(...shares) - Math.min(...shares)).toBeLessThan(0.02);
      await page.close();
    },
  );

  test.each([
    ["table", 1280],
    ["table", 1920],
    ["compact", 1280],
    ["compact", 1920],
  ])(
    "the drag and expand buttons of the Orders %s view touch at %i px",
    async (browser, view, width) => {
      const page = await open(browser, ordersIn(view), { width });
      const drag = await handle(page, "Order 0000").boundingBox();
      const expand = await page.getByRole("button", { name: "Expand row" }).first().boundingBox();
      if (!drag || !expand) throw new Error("The row has no buttons");
      expect(expand.x - (drag.x + drag.width)).toBeCloseTo(0, 0);
      await page.close();
    },
  );

  test.each<[string, List]>([
    ["the Orders table", ordersIn("table")],
    ["the compact Orders table", ordersIn("compact")],
    ["the Collection table", collectionIn("table")],
    ["the compact Collection table", collectionIn("compact")],
    ["an Order's own page", ORDER_PAGE],
  ])("the checkbox of %s is 12 px from the drag button", async (browser, _place, list) => {
    const page = await open(browser, list);
    const row = page.locator(`tr[data-row="${list.id}"]`);
    const checkbox = await row.getByRole("checkbox", { name: "Select row" }).boundingBox();
    const drag = await handle(page, list.title).boundingBox();
    if (!checkbox || !drag) throw new Error("The row has no controls");
    expect(drag.x - (checkbox.x + checkbox.width)).toBeCloseTo(12, 0);
    await page.close();
  });

  test("a selected row brings the whole selection, which stays selected", async (browser) => {
    const list = ordersIn("table");
    const page = await open(browser, list);
    const boxes = page.getByRole("checkbox", { name: "Select row" });
    for (const row of [0, 2]) await boxes.nth(row).click();
    const { x, y } = await centreOf(page, "Order 0002");
    const target = await centreOf(page, "Order 0005");
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 20, { steps: 4 });
    await page.getByText("2 orders", { exact: true }).waitFor();
    await page.mouse.move(target.x, target.y, { steps: 6 });
    await page.getByText("2 orders is over position 6 of 2000.").waitFor({ state: "attached" });
    await page.mouse.up();
    await moveSaved(page, list);
    await page.waitForTimeout(300);
    const top = ["order-1", "order-3", "order-4", "order-5", "order-0", "order-2", "order-6"];
    const shown = await shownIds(page);
    expect(shown.slice(0, top.length)).toEqual(top);
    await page.getByText("2 selected · 2,000 orders").waitFor();
    await page.close();
  });

  test("Escape gives up a drag and sends nothing", async (browser) => {
    const list = ordersIn("table");
    const page = await open(browser, list);
    const { x, y } = await centreOf(page, list.title);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 200, { steps: 6 });
    await page.keyboard.press("Escape");
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await movesSent(page, list)).toBe(0);
    const [first] = await shownIds(page);
    expect(first).toBe(list.id);
    await page.close();
  });
});

describe("by touch in Chromium", () => {
  const test = testIn(chromium, 60_000);

  const touch = (session: CDPSession, type: string, x: number, y: number) =>
    session.send("Input.dispatchTouchEvent", {
      type: type as "touchStart" | "touchMove" | "touchEnd",
      touchPoints: type === "touchEnd" ? [] : [{ x, y }],
    });

  test("a swipe that starts on a handle scrolls, and a touch that holds drags past the first screen", async (browser) => {
    const list = ordersIn("grid");
    const page = await open(browser, list, { width: 360 });
    const session = await page.context().newCDPSession(page);
    const swiped = await centreOf(page, "Order 0002");
    await touch(session, "touchStart", swiped.x, swiped.y);
    for (let step = 1; step <= 10; step += 1) {
      await touch(session, "touchMove", swiped.x, swiped.y - step * 20);
      await page.waitForTimeout(16);
    }
    await touch(session, "touchEnd", 0, 0);
    await page.waitForFunction(() => window.scrollY > 100);
    await page.waitForTimeout(500);
    expect(await movesSent(page, list)).toBe(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    const { x, y } = await centreOf(page, list.title);
    await touch(session, "touchStart", x, y);
    await page.waitForTimeout(400);
    for (let step = 1; step <= 10; step += 1) {
      await touch(session, "touchMove", x, y + ((795 - y) * step) / 10);
      await page.waitForTimeout(16);
    }
    expect(await scrollUnderDrag(page, 4000, x)).toBe(0);
    await touch(session, "touchMove", x, 400);
    await page.waitForTimeout(400);
    const anchor = await rowInView(page, x);
    await touch(session, "touchMove", x, anchor.y);
    await page.waitForTimeout(100);
    await touch(session, "touchEnd", 0, 0);
    await expectMovedTo(page, list, anchor.id);
    await page.close();
  });
});
