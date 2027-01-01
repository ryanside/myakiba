import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { chromium, firefox } from "playwright";
import type { Browser, Locator, Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

let server: Awaited<ReturnType<typeof serveHarness>>;
let browser: Browser;

beforeAll(async () => {
  server = await serveHarness("board");
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await server.stop();
});

const PHONE = { width: 360, height: 740 };
type Point = readonly [x: number, y: number];

const scrollToBoard = (page: Page) =>
  page.locator('[data-slot="kanban"]').evaluate((board) => {
    window.scrollTo(0, board.getBoundingClientRect().top + window.scrollY - 80);
  });

async function openOnPhone(cards: number) {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`${server.href}dashboard?cards=${cards}`);
  await page.locator('[data-slot="kanban-item"]').first().waitFor();
  await scrollToBoard(page);
  const client = await context.newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", at?: Point) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: at ? [{ x: at[0], y: at[1] }] : [],
    });
  const slide = async (from: Point, to: Point) => {
    for (let step = 1; step <= 12; step++) {
      const at = (axis: 0 | 1) => from[axis] + ((to[axis] - from[axis]) * step) / 12;
      await touch("touchMove", [at(0), at(1)]);
      await page.waitForTimeout(16);
    }
  };
  return { page, touch, slide, close: () => context.close() };
}

const cardsOf = (page: Page, column: string) =>
  page
    .locator(`[data-slot="kanban-column"][data-value="${column}"] [data-slot="kanban-item"]`)
    .evaluateAll((cards) =>
      cards.map((card) => (card instanceof HTMLElement ? card.dataset["value"] : undefined)),
    );

const boardLeft = (page: Page) =>
  page.locator('[data-slot="kanban"]').evaluate((board) => Math.round(board.scrollLeft));

const columnAtStart = (page: Page) =>
  page.locator('[data-slot="kanban-column"]').evaluateAll((columns) => {
    const column = columns.find((one) => Math.abs(one.getBoundingClientRect().left - 16) < 2);
    return column instanceof HTMLElement ? column.dataset["value"] : undefined;
  });

test("the page never scrolls sideways, and the next column's edge is in sight", async () => {
  const { page, close } = await openOnPhone(75);
  const shippedLeft = await page
    .locator('[data-slot="kanban-column"][data-value="Shipped"]')
    .evaluate((column) => column.getBoundingClientRect().left);

  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(PHONE.width);
  expect(shippedLeft).toBeLessThan(PHONE.width - 30);
  await close();
});

test("a swipe that starts on a card scrolls the page or the columns, and picks nothing up", async () => {
  const { page, touch, slide, close } = await openOnPhone(6);
  const top = await page.evaluate(() => window.scrollY);

  await touch("touchStart", [150, 600]);
  await slide([150, 600], [150, 350]);
  await touch("touchEnd");
  await page.waitForTimeout(600);
  const scrolledTop = await page.evaluate(() => window.scrollY);
  await touch("touchStart", [300, 400]);
  await slide([300, 400], [100, 400]);
  await touch("touchEnd");
  await page.waitForTimeout(900);

  expect(scrolledTop - top).toBeGreaterThan(150);
  expect(await columnAtStart(page)).toBe("Shipped");
  expect(await page.evaluate(() => window.writes)).toEqual([]);
  await close();
});

test("a card held at the side brings in one column at a time, and drops in the one in view", async () => {
  const { page, touch, slide, close } = await openOnPhone(6);

  const card = await handleOf(page, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  const y = card.y + 20;
  await touch("touchStart", [150, y]);
  await page.waitForTimeout(400);
  await slide([150, y], [340, y]);
  const leftBeforeStep = await boardLeft(page);
  const shippedBeforeStep = await cardsOf(page, "Shipped");
  await page.waitForFunction(() => {
    const column = document.querySelector('[data-slot="kanban-column"][data-value="Shipped"]');
    return Math.abs((column?.getBoundingClientRect().left ?? 0) - 16) < 2;
  });
  await page.waitForTimeout(600);
  await touch("touchEnd");
  await page.waitForTimeout(600);

  expect({ left: leftBeforeStep, shipped: shippedBeforeStep.length }).toEqual({
    left: 0,
    shipped: 6,
  });
  expect(await columnAtStart(page)).toBe("Shipped");
  const shipped = await cardsOf(page, "Shipped");
  expect(shipped.slice(0, 2)).toEqual(["Ordered-0", "Shipped-0"]);
  expect(await page.evaluate(() => window.writes)).toMatchObject([
    { path: "/api/orders/Ordered-0/board-move", body: { status: "Shipped" } },
  ]);
  await close();
});

test("the Overdue badge stays inside a card with a long title and a long Shop", async () => {
  const { page, close } = await openOnPhone(6);
  const fits = await page
    .getByText("Overdue", { exact: true })
    .first()
    .evaluate((badge) => {
      const card = badge.closest('[data-slot="kanban-item"]')?.getBoundingClientRect();
      const { left, right, height } = badge.getBoundingClientRect();
      const total = badge.parentElement?.lastElementChild?.getBoundingClientRect();
      return {
        inside: !!card && !!total && left > card.left && total.right < card.right,
        clear: !!total && right <= total.left,
        oneLine: height < 24,
      };
    });

  expect(fits).toEqual({ inside: true, clear: true, oneLine: true });
  await close();
});

async function openWithKeys(width: number, inBrowser = browser) {
  const page = await inBrowser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${server.href}dashboard?cards=3`);
  await page.locator('[data-slot="kanban-item"]').first().waitFor();
  await scrollToBoard(page);
  return page;
}

// The space beside the word Paid, from the card's corner.
const IN_EMPTY_SPACE = { x: 150, y: 85 };

const handleOf = (page: Page, orderId: string) =>
  page.locator(`[data-value="${orderId}"] [data-slot="kanban-item-handle"]`);

test("a mouse drops a card in the column under it, at 1280 px", async () => {
  const page = await openWithKeys(1280);
  const from = await handleOf(page, "Ordered-0").boundingBox();
  const to = await handleOf(page, "Owned-1").boundingBox();
  if (!from || !to) throw new Error("the cards are not on screen");

  await page.mouse.move(from.x + IN_EMPTY_SPACE.x, from.y + IN_EMPTY_SPACE.y);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 10, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(600);

  const owned = await cardsOf(page, "Owned");
  expect(owned).toContain("Ordered-0");
  expect(await page.evaluate(() => window.writes)).toMatchObject([
    { path: "/api/orders/Ordered-0/board-move", body: { status: "Owned" } },
  ]);
  await page.close();
});

test("a card's empty space and words hold it, and only its picture, title, date values and Paid are for clicking", async () => {
  const page = await openWithKeys(1280);
  const card = page.locator('[data-slot="kanban-item"][data-value="Ordered-0"]');
  const boxOf = async (part: Locator) => {
    const box = await part.boundingBox();
    if (!box) throw new Error("the part is not on screen");
    return { ...box, right: box.x + box.width, middle: box.y + box.height / 2 };
  };
  const at = (x: number, y: number) =>
    page.evaluate(
      ([left, top]) => {
        const element = document.elementFromPoint(left, top);
        if (!element) throw new Error("nothing is there");
        const control = element.closest("a, button, [role=checkbox]");
        return `${control?.getAttribute("role") ?? control?.localName ?? "card"} ${getComputedStyle(element).cursor}`;
      },
      [x, y] as const,
    );
  const title = await boxOf(card.getByRole("link", { name: "Ordered 0" }));
  const total = await boxOf(card.getByText("$100.00"));
  const word = await boxOf(card.getByText("Ordered", { exact: true }));
  const value = await boxOf(card.getByText("01/05/2026"));
  const paid = await boxOf(card.getByText("Paid", { exact: true }));
  const box = await boxOf(card.getByRole("checkbox"));
  const handle = await boxOf(handleOf(page, "Ordered-0"));

  expect({
    picture: await at(handle.x + 30, handle.y + 30),
    betweenPictureAndTitle: await at(title.x - 5, title.middle),
    title: await at(title.x + 5, title.middle),
    afterTitle: await at(total.right - 5, title.middle),
    word: await at(word.x + 5, word.middle),
    betweenWordAndValue: await at((word.right + value.x) / 2, word.middle),
    value: await at(value.x + 5, value.middle),
    besidePaid: await at(paid.right + 40, paid.middle),
    paidBox: await at(box.x + box.width / 2, box.middle),
  }).toEqual({
    picture: "a pointer",
    betweenPictureAndTitle: "a pointer",
    title: "a pointer",
    afterTitle: "card grab",
    word: "card grab",
    betweenWordAndValue: "card grab",
    value: "button default",
    besidePaid: "card grab",
    paidBox: "checkbox default",
  });

  await page.mouse.move((word.right + value.x) / 2, word.middle);
  await page.mouse.down();
  const shipped = await boxOf(handleOf(page, "Shipped-1"));
  await page.mouse.move(shipped.x + 100, shipped.y + 10, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(600);
  expect(await cardsOf(page, "Shipped")).toContain("Ordered-0");
  await page.close();
});

test("a press on a card's picture never picks the card up, and a click on it opens the Order", async () => {
  const page = await openWithKeys(1280);
  const card = await handleOf(page, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  const held = () => page.locator('[data-slot="kanban"][data-dragging="true"]').count();

  await page.mouse.move(card.x + 30, card.y + 30);
  await page.mouse.down();
  await page.mouse.move(card.x + 200, card.y + 150, { steps: 10 });
  await page.waitForTimeout(200);
  expect(await held()).toBe(0);
  await page.mouse.up();
  await page.waitForTimeout(300);
  expect(page.url()).toContain("/dashboard");

  await page.mouse.click(card.x + 30, card.y + 30);
  await page.waitForURL(/\/orders\/Ordered-0/u, { timeout: 5000 });
  await page.close();

  const phone = await openOnPhone(3);
  const onPhone = await handleOf(phone.page, "Ordered-0").boundingBox();
  if (!onPhone) throw new Error("the card is not on screen");
  await phone.touch("touchStart", [onPhone.x + 30, onPhone.y + 30]);
  await phone.page.waitForTimeout(400);
  expect(await phone.page.locator('[data-slot="kanban"][data-dragging="true"]').count()).toBe(0);
  await phone.touch("touchEnd");
  await phone.close();
});

testIn(firefox, 60_000, { alone: true }).each(["picture", "title"])(
  "in Firefox, a press on a card's %s that is let go elsewhere opens nothing",
  async (ownBrowser, part) => {
    const page = await openWithKeys(1280, ownBrowser);
    const card = await handleOf(page, "Ordered-0").boundingBox();
    if (!card) throw new Error("the card is not on screen");
    const [x, y] = [
      card.x + (part === "picture" ? 30 : 80),
      card.y + (part === "picture" ? 30 : 25),
    ];
    const pressed = await page.evaluate(
      ([left, top]) => document.elementFromPoint(left, top)?.closest("a") !== null,
      [x, y] as const,
    );

    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 200, y + 150, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(600);

    expect(pressed).toBe(true);
    expect(page.url()).toContain("/dashboard");
    await page.mouse.click(x, y);
    await page.waitForURL(/\/orders\/Ordered-0/u, { timeout: 5000 });
    await page.close();
  },
);

test("a press held or dragged inside an open calendar sets a date and never moves the card behind it", async () => {
  const phone = await openOnPhone(3);
  const dated = phone.page.locator('[data-slot="kanban-item"][data-value="Ordered-0"]');
  await dated.getByRole("button", { name: /^Ordered/u }).tap();
  const day = await phone.page.getByRole("button", { name: /January 25th, 2026/u }).boundingBox();
  if (!day) throw new Error("the day is not on screen");
  await phone.touch("touchStart", [day.x + day.width / 2, day.y + day.height / 2]);
  await phone.page.waitForTimeout(430);
  await phone.touch("touchEnd");
  await phone.page.waitForTimeout(600);
  const byFinger = await phone.page.evaluate(() => window.writes);
  await phone.close();

  const page = await openWithKeys(1280);
  const card = page.locator('[data-slot="kanban-item"][data-value="Ordered-0"]');
  await card.getByRole("button", { name: /^Ordered/u }).click();
  const from = await page.getByRole("button", { name: /January 25th, 2026/u }).boundingBox();
  const to = await handleOf(page, "Shipped-1").boundingBox();
  if (!from || !to) throw new Error("the day or the card is not on screen");
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width - 30, to.y + 10, { steps: 10 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(600);
  const byMouse = await page.evaluate(() => window.writes);
  await page.close();

  expect(JSON.stringify(byFinger)).toContain("2026-01-25");
  expect(JSON.stringify(byFinger)).not.toContain("board-move");
  expect(byMouse).toEqual([]);
});

test("a held card shows the grabbing hand over every part of the board", async () => {
  const page = await openWithKeys(1280);
  const card = await handleOf(page, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  await page.mouse.move(card.x + IN_EMPTY_SPACE.x, card.y + IN_EMPTY_SPACE.y);
  await page.mouse.down();
  await page.mouse.move(card.x + IN_EMPTY_SPACE.x + 20, card.y + IN_EMPTY_SPACE.y, { steps: 5 });
  await page.waitForTimeout(200);

  const cursors = await page
    .locator(
      '[data-slot="kanban"] :is(a, button, [role="checkbox"], [data-slot="kanban-item-handle"])',
    )
    .evaluateAll((parts) => [...new Set(parts.map((part) => getComputedStyle(part).cursor))]);

  expect(cursors).toEqual(["grabbing"]);
  await page.close();
});

test.each([360, 1280])(
  "the keyboard moves a card to the next column, shows it and keeps the focus on it, at %i px",
  async (width) => {
    const page = await openWithKeys(width);

    await handleOf(page, "Ordered-0").focus();
    await page.keyboard.press("Space");
    await page.waitForTimeout(200);
    await page.keyboard.press("ArrowRight");
    await page.waitForTimeout(400);
    await page.keyboard.press("Space");
    await page.waitForTimeout(600);

    const card = await handleOf(page, "Ordered-0").boundingBox();
    expect(card && card.x >= 0 && card.x + card.width <= width).toBe(true);
    expect(await cardsOf(page, "Shipped")).toContain("Ordered-0");
    const handle = handleOf(page, "Ordered-0");
    expect(await handle.evaluate((element) => element === document.activeElement)).toBe(true);
    expect(await page.evaluate(() => window.writes)).toMatchObject([
      { path: "/api/orders/Ordered-0/board-move", body: { status: "Shipped" } },
    ]);
    await page.close();
  },
);

test("Escape sends a card the keyboard holds over another column back, and keeps the focus on it", async () => {
  const page = await openWithKeys(1280);
  const focusedCard = () =>
    page.evaluate(() => {
      const card = document.activeElement?.closest<HTMLElement>('[data-slot="kanban-item"]');
      const column = card?.closest<HTMLElement>('[data-slot="kanban-column"]');
      return [card?.dataset["value"], column?.dataset["value"]];
    });

  await handleOf(page, "Ordered-0").focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(200);
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(400);
  const inHand = await cardsOf(page, "Shipped");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(600);

  expect(inHand).toContain("Ordered-0");
  expect(await cardsOf(page, "Ordered")).toEqual(["Ordered-0", "Ordered-1", "Ordered-2"]);
  expect(await focusedCard()).toEqual(["Ordered-0", "Ordered"]);
  expect(await page.evaluate(() => window.writes)).toEqual([]);
  await page.close();
});

test("a card held by its title is picked up, and a tap on the title opens the Order", async () => {
  const { page, touch, close } = await openOnPhone(3);
  const title = await page.getByRole("link", { name: "Ordered 0" }).boundingBox();
  if (!title) throw new Error("the title is not on screen");
  const at: Point = [title.x + 20, title.y + title.height / 2];

  await touch("touchStart", at);
  await page.waitForTimeout(400);
  const held = await page.locator('[data-slot="kanban"]').getAttribute("data-dragging");
  await touch("touchEnd");
  await page.waitForTimeout(400);
  const afterHold = page.url();
  await page.touchscreen.tap(at[0], at[1]);
  await page.waitForURL(/\/orders\/Ordered-0/u);

  expect(held).toBe("true");
  expect(afterHold).toContain("/dashboard");
  await close();
});

test("a finger that rests on Paid or a date uses it, and one that moves from a date scrolls", async () => {
  const { page, touch, slide, close } = await openOnPhone(6);
  const card = page.locator('[data-slot="kanban-item"][data-value="Ordered-0"]');
  const paid = card.getByRole("checkbox");
  const date = card.getByRole("button", { name: /^Payment/u });
  const held = () => page.locator('[data-slot="kanban"][data-dragging="true"]').count();
  const middleOf = async (control: typeof paid): Promise<Point> => {
    const box = await control.boundingBox();
    if (!box) throw new Error("the control is not on screen");
    return [box.x + box.width / 2, box.y + box.height / 2];
  };
  const rest = async (control: typeof paid) => {
    await touch("touchStart", await middleOf(control));
    await page.waitForTimeout(400);
    const lifted = (await held()) > 0;
    await touch("touchEnd");
    await page.waitForTimeout(400);
    return lifted;
  };

  const liftedByPaid = await rest(paid);
  const sent = await page.evaluate(() => window.writes);
  const liftedByDate = await rest(date);
  const pickers = await page.locator('[data-slot="popover-content"]').count();
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  const top = await page.evaluate(() => window.scrollY);
  const at = await middleOf(date);
  await touch("touchStart", at);
  await slide(at, [at[0], at[1] - 200]);
  await touch("touchEnd");
  await page.waitForTimeout(600);
  const scrolledTop = await page.evaluate(() => window.scrollY);
  const next = await middleOf(page.locator('[data-value="Ordered-2"]').getByText("Payment"));
  await touch("touchStart", [next[0] + 200, next[1]]);
  await slide([next[0] + 200, next[1]], [next[0], next[1]]);
  await touch("touchEnd");
  await page.waitForTimeout(900);

  expect({ liftedByPaid, liftedByDate, pickers }).toEqual({
    liftedByPaid: false,
    liftedByDate: false,
    pickers: 1,
  });
  expect(sent).toMatchObject([
    { path: "/api/orders/fill", body: { fill: { field: "paid", value: false } } },
  ]);
  expect(scrolledTop - top).toBeGreaterThan(100);
  expect(await columnAtStart(page)).toBe("Shipped");
  await close();
});

const FIRST_BELOW_SECOND = {
  path: "/api/orders/Ordered-0/board-move",
  body: { anchorId: "Ordered-1", placement: "after" },
};

test("a finger, a mouse and the keyboard each move a card within its column", async () => {
  const phone = await openOnPhone(3);
  const start = await handleOf(phone.page, "Ordered-0").boundingBox();
  if (!start) throw new Error("the card is not on screen");
  const from: Point = [start.x + IN_EMPTY_SPACE.x, start.y + IN_EMPTY_SPACE.y];
  await phone.touch("touchStart", from);
  await phone.page.waitForTimeout(400);
  await phone.slide(from, [from[0], from[1] + start.height]);
  await phone.page.waitForTimeout(200);
  await phone.touch("touchEnd");
  await phone.page.waitForTimeout(600);
  const byFinger = await phone.page.evaluate(() => window.writes);
  expect(await cardsOf(phone.page, "Ordered")).toEqual(["Ordered-1", "Ordered-0", "Ordered-2"]);
  await phone.close();

  const mouse = await openWithKeys(1280);
  const card = await handleOf(mouse, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  const [x, y] = [card.x + IN_EMPTY_SPACE.x, card.y + IN_EMPTY_SPACE.y];
  await mouse.mouse.move(x, y);
  await mouse.mouse.down();
  await mouse.mouse.move(x, y + card.height, { steps: 15 });
  await mouse.waitForTimeout(200);
  await mouse.mouse.up();
  await mouse.waitForTimeout(600);
  const byMouse = await mouse.evaluate(() => window.writes);
  await mouse.close();

  const keys = await openWithKeys(1280);
  await handleOf(keys, "Ordered-0").focus();
  await keys.keyboard.press("Space");
  await keys.waitForTimeout(200);
  await keys.keyboard.press("ArrowDown");
  await keys.waitForTimeout(300);
  await keys.keyboard.press("Space");
  await keys.waitForTimeout(600);
  const byKeyboard = await keys.evaluate(() => window.writes);
  await keys.close();

  expect(byFinger).toMatchObject([FIRST_BELOW_SECOND]);
  expect(byMouse).toMatchObject([FIRST_BELOW_SECOND]);
  expect(byKeyboard).toMatchObject([FIRST_BELOW_SECOND]);
});
