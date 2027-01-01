import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test";
import { chromium } from "playwright";
import type { Browser, Locator } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

let server: Awaited<ReturnType<typeof serveHarness>>;

beforeAll(async () => {
  server = await serveHarness("focus-rings");
});

afterAll(() => server.stop());

const test = testIn(chromium, 60_000);

async function openMarch(browser: Browser, today = "2026-03-20") {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  page.setDefaultTimeout(10_000);
  await page.clock.setFixedTime(new Date(`${today}T12:00:00`));
  await page.goto(server.href);
  await page.getByRole("button", { name: "03/14/2026" }).first().click();
  const day = (name: string) => page.getByRole("grid").getByRole("button", { name });
  await day("March 14th, 2026").waitFor();
  return { page, day };
}

const styleOf = (element: Locator) =>
  element.evaluate(async (node) => {
    await Promise.all(node.getAnimations().map((animation) => animation.finished));
    const style = getComputedStyle(node);
    return {
      text: style.color,
      fill: style.backgroundColor,
      corners: [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ],
    };
  });

test("the selected day keeps its number's color under the mouse", async (browser) => {
  const { page, day } = await openMarch(browser);
  const selected = day("March 14th, 2026");
  await page.mouse.move(0, 0);
  const { text } = await styleOf(selected);

  await selected.hover();

  const hovered = await styleOf(selected);
  expect(hovered.text).toBe(text);
});

test("a selected Saturday is as round on its right as on its left", async (browser) => {
  const { day } = await openMarch(browser);
  const { corners } = await styleOf(day("March 14th, 2026"));
  expect(new Set(corners).size).toBe(1);
});

test("days of the next month are dimmer than the shown month's", async (browser) => {
  const { day } = await openMarch(browser);
  const shown = await styleOf(day("March 31st, 2026"));
  const next = await styleOf(day("April 1st, 2026"));
  expect(next.text).not.toBe(shown.text);
});

test("today shows no square behind it once it is selected", async (browser) => {
  const { page } = await openMarch(browser, "2026-03-14");
  const cell = page.getByRole("gridcell", { selected: true });
  const { fill } = await styleOf(cell);
  expect(fill).toBe("rgba(0, 0, 0, 0)");
});
