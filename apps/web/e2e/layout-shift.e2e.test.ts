import { afterAll, beforeAll, expect } from "bun:test";
import { chromium } from "playwright";
import type { Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

let server: Awaited<ReturnType<typeof serveHarness>>;

beforeAll(async () => {
  server = await serveHarness("board");
}, 120_000);

afterAll(async () => {
  await server.stop();
});

const test = testIn(chromium, 60_000);

/** What both Dashboard tabs show, from the top of the page to the bottom. */
const LANDMARKS = {
  tabs: '[data-slot="tabs-list"]',
  figures: '[data-slot="tabs-content"] > *:nth-child(1)',
  panels: '[data-slot="tabs-content"] > *:nth-child(2)',
  calendar: '[data-slot="tabs-content"] button[aria-label="Next month"]',
  board: '[data-slot="kanban"]',
} as const;

declare global {
  interface Window {
    places: () => [name: string, places: string[]][];
  }
}

/** Notes where each landmark is in every frame, so a jump that lasts one frame counts too. */
async function watch(page: Page): Promise<void> {
  await page.evaluate((landmarks) => {
    const seen = new Map<string, Set<string>>();
    const look = () => {
      for (const [name, selector] of Object.entries(landmarks)) {
        const shown = [...document.querySelectorAll(selector)].findLast(
          (element) => element.getClientRects().length > 0,
        );
        if (!shown) continue;
        const { left, top } = shown.getBoundingClientRect();
        const places = seen.get(name) ?? new Set();
        seen.set(name, places.add(`${Math.round(left)},${Math.round(top + window.scrollY)}`));
      }
      requestAnimationFrame(look);
    };
    look();
    window.places = () => [...seen].map(([name, at]) => [name, [...at]]);
  }, LANDMARKS);
}

test.each([1440, 768, 390, 360])(
  "at %d px nothing on the Dashboard moves when its tabs change",
  async (browser, width) => {
    const page = await browser.newPage({
      viewport: { width, height: 1100 },
      reducedMotion: "reduce",
    });
    await page.goto(`${server.href}dashboard?answersAfterMs=300`);
    await page.locator('[data-slot="kanban-item"]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await watch(page);

    // The first visit loads the month, and the later ones already have their figures.
    for (const tab of ["Monthly", "Overview", "Monthly"]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.locator('[data-slot="kanban-item"]').first().waitFor();
      await page.waitForTimeout(400);
    }

    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const seen = await page.evaluate(() => window.places());
    expect(seen.map(([name]) => name).toSorted()).toEqual(Object.keys(LANDMARKS).toSorted());
    expect(seen.filter(([, at]) => at.length > 1)).toEqual([]);
  },
);
