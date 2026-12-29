import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test";
import { chromium } from "playwright";
import type { Browser, Locator } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

const test = testIn(chromium, 60_000);

let server: Awaited<ReturnType<typeof serveHarness>>;

beforeAll(async () => {
  server = await serveHarness("focus-rings");
});

afterAll(async () => {
  await server.stop();
});

async function openTable(browser: Browser) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto(server.href);
  const table = page.getByRole("table").first();
  await table.waitFor();
  await page.evaluate(() => document.fonts.ready);
  const cell = (column: string) => table.locator(`tbody td[data-col="${column}"]`).first();
  return { page, table, cell };
}

type Side = "left" | "right";

const textEdge = (within: Locator, side: Side) =>
  within.evaluate((element, edge) => {
    const text = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode();
    if (!text) throw new Error("no text to measure");
    const range = document.createRange();
    range.selectNodeContents(text);
    return range.getBoundingClientRect()[edge];
  }, side);

const fieldTextEdge = (field: Locator, side: Side) =>
  field.evaluate((element, edge) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const px = Number.parseFloat;
    return edge === "left"
      ? box.left + px(style.borderLeftWidth) + px(style.paddingLeft)
      : box.right - px(style.borderRightWidth) - px(style.paddingRight);
  }, side);

type ColumnRow = [name: string, column: string, side: Side];

const PLAIN: ColumnRow[] = [["Scale", "scale", "left"]];
const EDITABLE: ColumnRow[] = [
  ["Shop", "shop", "left"],
  ["Price", "price", "right"],
];

test.each([...PLAIN, ...EDITABLE])(
  "the %s header and its cells share a text edge",
  async (browser, name, column, side) => {
    const { page, table, cell } = await openTable(browser);

    const header = await textEdge(table.getByRole("columnheader", { name }), side);
    const value = await textEdge(cell(column), side);

    expect(Math.abs(header - value)).toBeLessThanOrEqual(0.5);
    await page.close();
  },
);

test.each(EDITABLE)(
  "opening a %s cell leaves its text in place",
  async (browser, _name, column, side) => {
    const { page, cell } = await openTable(browser);

    const closed = await textEdge(cell(column), side);
    await cell(column).getByRole("button").click();
    const open = await fieldTextEdge(cell(column).getByRole("textbox"), side);

    expect(Math.abs(open - closed)).toBeLessThanOrEqual(0.5);
    await page.close();
  },
);

test.each<[side: string, x: number, y: number]>([
  ["left", -12, 0],
  ["right", 12, 0],
  ["top", 0, -12],
  ["bottom", 0, 12],
])(
  "a click 12px from the center of the action bar's close button, to the %s, closes the bar",
  async (browser, _side, x, y) => {
    const { page } = await openTable(browser);
    await page.getByRole("button", { name: "Select both" }).click();
    const close = page.getByRole("button", { name: "Clear selection" });
    await close.click({ trial: true });
    const box = await close.boundingBox();
    if (!box) throw new Error("the close button is not on screen");

    await page.mouse.click(box.x + box.width / 2 + x, box.y + box.height / 2 + y);

    await page.getByRole("toolbar").waitFor({ state: "detached", timeout: 2000 });
    await page.close();
  },
);
