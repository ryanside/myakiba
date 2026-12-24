// A focused field's ring, laid out by a real browser with the app's stylesheet. Unit tests run in a
// DOM that applies no CSS, so they cannot see an overflow container cut a ring off at its edge.
import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { Browser } from "playwright";

setDefaultTimeout(120_000);

const WEB = path.join(import.meta.dir, "..");
const out = mkdtempSync(path.join(tmpdir(), "focus-rings-"));
let server: ReturnType<typeof Bun.serve>;
let browser: Browser;

beforeAll(async () => {
  const build = Bun.spawnSync(
    [
      "bun",
      "run",
      "e2e:build:focus-rings",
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
  if (build.exitCode !== 0) throw new Error("The focus ring harness did not build");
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

type Cut = { readonly control: string; readonly clippedBy: string; readonly px: number };

/**
 * How far the window and each ancestor that clips cut into the focused element's ring, on any side. A scroller
 * counts only where the element's own box is in view, since the rest is out of view by scrolling.
 */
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
  await page.goto(server.url.href);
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

test.each([
  ["Edit Order", ["orderDate", "releaseDate", "paymentDate", "shippingDate", "collectionDate"]],
  ["Edit Item", ["orderDate", "paymentDate", "shippingDate", "collectionDate"]],
] as const)("at 360 px, %s shows each date whole, inside its own column", async (sheet, dates) => {
  const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
  await page.goto(server.url.href);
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
    return {
      pastWindow: Math.max(0, sheetBox.width - window.innerWidth),
      pastSheet: [...element.querySelectorAll("button, input, label")]
        .filter((control) => control.getBoundingClientRect().right > sheetBox.right + 0.5)
        .map((control) => control.id || control.textContent),
    };
  });
  expect(overflow).toEqual({ pastWindow: 0, pastSheet: [] });
  await page.close();
});
