// The Dashboard board in a real browser at phone width. Unit tests run in a DOM that neither
// scrolls nor turns a finger into a swipe, so they cannot see a drag fight the page's scroll.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "board-"));
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = Bun.spawnSync(
    ["bun", "run", "e2e:build:board", "--outDir", out, "--emptyOutDir", "--logLevel", "error"],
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
  if (build.exitCode !== 0) throw new Error("The board harness did not build");
  server = Bun.serve({
    port: 0,
    async fetch(request) {
      const file = Bun.file(path.join(out, new URL(request.url).pathname));
      return new Response((await file.exists()) ? file : Bun.file(path.join(out, "index.html")));
    },
  });
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

const PHONE = { width: 360, height: 740 };
type Point = readonly [x: number, y: number];

const scrollToBoard = (page: Page) =>
  page.locator('[data-slot="kanban"]').evaluate((board) => {
    window.scrollTo(0, board.getBoundingClientRect().top + window.scrollY - 80);
  });

/** The board on a phone, scrolled to its top, and a finger. */
async function openOnPhone(cards: number) {
  const context = await browser.newContext({ viewport: PHONE, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await page.goto(`${server.url}dashboard?cards=${cards}`);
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

/** The column that starts at the page's gutter, or nothing while the board is between two. */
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
  // Time for a person to see the column and let go.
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
    { path: "/api/orders/Ordered-0", body: { order: { status: "Shipped" } } },
  ]);
  await close();
});

test("the Overdue badge stays inside a card with a long title and a long Shop", async () => {
  const { page, close } = await openOnPhone(6);
  const fits = await page
    .getByText("Overdue")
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

/** The board with a mouse and a keyboard. */
async function openWithKeys(width: number) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  await page.goto(`${server.url}dashboard?cards=3`);
  await page.locator('[data-slot="kanban-item"]').first().waitFor();
  await scrollToBoard(page);
  return page;
}

const handleOf = (page: Page, orderId: string) =>
  page.locator(`[data-value="${orderId}"] [data-slot="kanban-item-handle"]`);

test("a mouse drops a card in the column under it, at 1280 px", async () => {
  const page = await openWithKeys(1280);
  const from = await handleOf(page, "Ordered-0").boundingBox();
  const to = await handleOf(page, "Owned-1").boundingBox();
  if (!from || !to) throw new Error("the cards are not on screen");

  await page.mouse.move(from.x + 30, from.y + 20);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 10, { steps: 20 });
  await page.waitForTimeout(200);
  await page.mouse.up();
  await page.waitForTimeout(600);

  const owned = await cardsOf(page, "Owned");
  expect(owned).toContain("Ordered-0");
  expect(await page.evaluate(() => window.writes)).toMatchObject([
    { path: "/api/orders/Ordered-0", body: { order: { status: "Owned" } } },
  ]);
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
      { path: "/api/orders/Ordered-0", body: { order: { status: "Shipped" } } },
    ]);
    await page.close();
  },
);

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

const choose = async (page: Page, sort: "By date" | "Manual") => {
  await page.getByRole("button", { name: sort, exact: true }).click();
  await page.waitForTimeout(300);
};
const FIRST_BELOW_SECOND = {
  path: "/api/orders/order",
  body: { movedIds: ["Ordered-0"], anchorId: "Ordered-1", placement: "after" },
};

test("in Manual a finger, a mouse and the keyboard each move a card within its column", async () => {
  const phone = await openOnPhone(3);
  await choose(phone.page, "Manual");
  const start = await handleOf(phone.page, "Ordered-0").boundingBox();
  if (!start) throw new Error("the card is not on screen");
  const from: Point = [start.x + 60, start.y + 20];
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
  await choose(mouse, "Manual");
  const card = await handleOf(mouse, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  await mouse.mouse.move(card.x + 60, card.y + 20);
  await mouse.mouse.down();
  await mouse.mouse.move(card.x + 60, card.y + 20 + card.height, { steps: 15 });
  await mouse.waitForTimeout(200);
  await mouse.mouse.up();
  await mouse.waitForTimeout(600);
  const byMouse = await mouse.evaluate(() => window.writes);
  await mouse.close();

  const keys = await openWithKeys(1280);
  await choose(keys, "Manual");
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

test("the choice outlives a reload, and By date a card dropped in its own column goes back", async () => {
  const page = await openWithKeys(1280);
  await choose(page, "Manual");
  await page.reload();
  const manual = page.getByRole("button", { name: "Manual", exact: true });
  await manual.waitFor();
  expect(await manual.getAttribute("aria-pressed")).toBe("true");
  await choose(page, "By date");

  const card = await handleOf(page, "Ordered-0").boundingBox();
  if (!card) throw new Error("the card is not on screen");
  await page.mouse.move(card.x + 60, card.y + 20);
  await page.mouse.down();
  await page.mouse.move(card.x + 60, card.y + 20 + card.height, { steps: 15 });
  await page.mouse.up();
  await page.waitForTimeout(600);

  expect(await cardsOf(page, "Ordered")).toEqual(["Ordered-0", "Ordered-1", "Ordered-2"]);
  expect(await page.evaluate(() => window.writes)).toEqual([]);
  await page.close();
});
