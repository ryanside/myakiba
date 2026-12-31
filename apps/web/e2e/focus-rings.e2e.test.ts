import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { chromium } from "playwright";
import type { Browser } from "playwright";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

let server: Awaited<ReturnType<typeof serveHarness>>;
let browser: Browser;

beforeAll(async () => {
  server = await serveHarness("focus-rings");
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await server.stop();
});

type Cut = { readonly control: string; readonly clippedBy: string; readonly px: number };

function cutsOfFocused(): { control: string; cuts: Cut[] } | null {
  const element = document.activeElement;
  if (!(element instanceof HTMLElement) || element === document.body) return null;
  const px = (value: string) => Number.parseFloat(value) || 0;
  const style = getComputedStyle(element);
  const outset = Math.max(
    0,
    ...style.boxShadow
      .split(/,(?![^(]*\))/)
      .filter((shadow) => shadow !== "none" && !/\binset\b/.test(shadow))
      .map((shadow) => {
        const [x = 0, y = 0, blur = 0, spread = 0] = (
          shadow.replaceAll(/[a-z-]+\([^)]*\)/g, "").match(/-?[\d.]+px/g) ?? []
        ).map(px);
        return spread + blur + Math.max(Math.abs(x), Math.abs(y));
      }),
    style.outlineStyle === "none" ? 0 : px(style.outlineWidth) + px(style.outlineOffset),
  );
  const box = element.getBoundingClientRect();
  const control =
    element.getAttribute("aria-label") ||
    (element.id.startsWith("base-ui") ? "" : element.id) ||
    `${element.dataset.slot ?? element.tagName.toLowerCase()} "${element.textContent?.trim()}"`;
  const cuts: Cut[] = [];
  const pastWindow = [-box.left, box.right - innerWidth, -box.top, box.bottom - innerHeight];
  const cutByWindow = Math.max(...pastWindow.map((past) => (past > 0.5 ? 0 : past + outset)));
  if (cutByWindow > 0.5) {
    cuts.push({ control, clippedBy: "window", px: Math.round(cutByWindow * 10) / 10 });
  }
  for (let ancestor = element.parentElement; ancestor; ancestor = ancestor.parentElement) {
    const clip = getComputedStyle(ancestor);
    const edge = ancestor.getBoundingClientRect();
    const cut = (overflow: string, past: number) => {
      if (overflow === "visible") return 0;
      if ((overflow === "auto" || overflow === "scroll") && past > 0.5) return 0;
      return past + outset;
    };
    const sides = [
      cut(clip.overflowX, edge.left + px(clip.borderLeftWidth) - box.left),
      cut(clip.overflowX, box.right - (edge.right - px(clip.borderRightWidth))),
      cut(clip.overflowY, edge.top + px(clip.borderTopWidth) - box.top),
      cut(clip.overflowY, box.bottom - (edge.bottom - px(clip.borderBottomWidth))),
    ];
    const deepest = Math.max(...sides);
    if (deepest > 0.5) {
      const slot = ancestor.dataset.slot ? `[data-slot=${ancestor.dataset.slot}]` : "";
      cuts.push({
        control,
        clippedBy: `${ancestor.tagName.toLowerCase()}${slot}.${[...ancestor.classList].slice(0, 3).join(".")}`,
        px: Math.round(deepest * 10) / 10,
      });
    }
  }
  return { control, cuts };
}

test("neither a container nor the window cuts off the focus ring of a field, cell, header or card", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.goto(server.href);
  await page.getByRole("textbox", { name: "Shop" }).first().waitFor();

  const visited: string[] = [];
  const cuts: Cut[] = [];
  for (let step = 0; step < 200; step++) {
    await page.keyboard.press("Tab");
    await page.evaluate(() => new Promise(requestAnimationFrame));
    const focused = await page.evaluate(cutsOfFocused);
    if (!focused) break;
    if (visited.length > 0 && focused.control === visited[0]) break;
    visited.push(focused.control);
    cuts.push(...focused.cuts);
  }

  expect(visited).toEqual(
    expect.arrayContaining([
      "price",
      "shop",
      "status",
      "orderDate",
      "notes",
      'button "Shop"',
      "Shop",
      "$170.00, edit Price",
      'select-trigger "Select release"',
      'a "Total Items4in Collection"',
    ]),
  );
  expect(cuts).toEqual([]);
  await page.close();
});

test("in forced colors, which drop box shadows, an outline shows which star has keyboard focus", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto(server.href);
  await page.getByRole("button", { name: "7.5", exact: true }).first().focus();
  await page.keyboard.press("Enter");
  const rating = page.getByRole("group", { name: "Rating" });
  await rating.waitFor();
  await rating.getByRole("button", { name: "2 stars" }).focus();
  await page.keyboard.press("Tab");

  const outlined = await rating.evaluate((group) =>
    [...group.querySelectorAll("*")]
      .filter((element) => getComputedStyle(element).outlineStyle !== "none")
      .map((element) =>
        [...element.querySelectorAll("button")].map((half) => half.getAttribute("aria-label")),
      ),
  );
  expect(outlined).toEqual([["2.5 stars", "3 stars"]]);
  await page.close();
});

test.each([
  ["Edit Order", ["orderDate", "releaseDate", "paymentDate", "shippingDate", "collectionDate"]],
  ["Edit Item", ["orderDate", "paymentDate", "shippingDate", "collectionDate"]],
] as const)("at 360 px, %s shows each date whole, inside its own column", async (sheet, dates) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
  await page.goto(server.href);
  await page.getByRole("button", { name: sheet, exact: true }).click();
  const dialog = page.getByRole("dialog", { name: sheet });
  await dialog.waitFor();
  await page.evaluate(() => document.fonts.ready);

  for (const id of dates) {
    const measured = await dialog.locator(`#${id}`).evaluate((button) => {
      const text = button.querySelector("[title]");
      const column = button.parentElement;
      if (!text || !column) throw new Error("the date button has no text or no column");
      const past = button.getBoundingClientRect().right - column.getBoundingClientRect().right;
      return {
        shown: text.textContent,
        cut: text.scrollWidth - text.clientWidth,
        past: Math.max(0, Math.round(past)),
      };
    });
    expect({ id, ...measured }).toEqual({ id, shown: "May 30, 2026", cut: 0, past: 0 });
  }
  const overflow = await dialog.evaluate((element) => {
    const sheetBox = element.getBoundingClientRect();
    const pastWindow = Math.round((sheetBox.width - window.innerWidth) * 10) / 10;
    return {
      pastWindow: Math.max(0, pastWindow),
      pastSheet: [...element.querySelectorAll("button, input, label")]
        .filter((control) => control.getBoundingClientRect().right > sheetBox.right + 0.5)
        .map((control) => control.id || control.textContent),
    };
  });
  expect(overflow).toEqual({ pastWindow: 0, pastSheet: [] });
  await page.close();
});

test.each([
  [1280, 700],
  [360, 640],
  [900, 360],
])(
  "at %p by %p, the List form keeps its title and buttons on screen under a long description",
  async (width, height) => {
    const page = await browser.newPage({ viewport: { width, height } });
    await page.goto(server.href);
    await page.getByRole("button", { name: "Edit List" }).click();
    const dialog = page.getByRole("dialog", { name: "Edit List" });
    const description = dialog.getByLabel("Description (optional)");
    await description.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
    await description.pressSequentially("The end");

    for (const part of [
      dialog.getByRole("heading", { name: "Edit List" }),
      dialog.getByRole("button", { name: "Save" }),
      dialog.getByRole("button", { name: "Cancel" }),
    ]) {
      const box = await part.boundingBox();
      if (!box) throw new Error("A part of the List form has no box");
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(height);
    }
    await dialog.getByRole("button", { name: "Save" }).click({ timeout: 5000 });
    await dialog.waitFor({ state: "hidden" });
    await page.close();
  },
);
