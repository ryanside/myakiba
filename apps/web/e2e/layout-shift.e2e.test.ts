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

const LANDMARKS = {
  tabs: '[data-slot="tabs-list"]',
  figures: '[data-slot="tabs-content"] > *:nth-child(1)',
  panels: '[data-slot="tabs-content"] > *:nth-child(2)',
  calendar: '[data-slot="tabs-content"] > *:nth-child(2) > *:nth-child(3)',
  releases:
    '[data-slot="tabs-content"] > *:nth-child(2) > *:nth-child(3) [data-slot="frame-panel-header"] + *',
  board: '[data-slot="kanban"]',
} as const;

const SCROLLED = 10;

const APP_SIDEBAR = "@media (width >= 48rem) { main { margin-left: 14rem } }";

declare global {
  interface Window {
    places: () => [name: string, places: string[]][];
  }
}

const PANEL_ONLY_IN = { Overview: "Active Orders", Monthly: "Paid Costs" } as const;

async function recordPlaces(page: Page): Promise<void> {
  await page.evaluate((landmarks) => {
    const seen = new Map<string, Set<string>>();
    const look = () => {
      for (const [name, selector] of Object.entries(landmarks)) {
        const shown = [...document.querySelectorAll(selector)].findLast(
          (element) => element.getClientRects().length > 0,
        );
        const { left, top } = shown?.getBoundingClientRect() ?? {};
        const places = seen.get(name) ?? new Set();
        const place = shown ? `${Math.round(left ?? 0)},${Math.round(top ?? 0)}` : "missing";
        seen.set(name, places.add(place));
      }
      requestAnimationFrame(look);
    };
    look();
    window.places = () => [...seen].map(([name, at]) => [name, [...at]]);
  }, LANDMARKS);
}

test.each([1440, 1280, 1024, 768, 390, 360, 320])(
  "at %d px nothing on the Dashboard moves when its tabs change",
  async (browser, width) => {
    const page = await browser.newPage({
      viewport: { width, height: 700 },
      isMobile: width < 768,
      reducedMotion: "reduce",
    });
    await page.goto(`${server.href}dashboard?answersAfterMs=300`);
    await page.addStyleTag({ content: APP_SIDEBAR });
    await page.locator('[data-slot="kanban-item"]').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate((top) => window.scrollTo(0, top), SCROLLED);
    await recordPlaces(page);

    for (const tab of ["Monthly", "Overview", "Monthly"] as const) {
      await page.getByRole("tab", { name: tab }).click();
      await page.locator('[data-slot="kanban-item"]').first().waitFor();
      await page.getByText(PANEL_ONLY_IN[tab], { exact: true }).waitFor();
      await page.waitForTimeout(400);
      expect(await page.getByRole("tab", { selected: true }).textContent()).toBe(tab);
      expect(await page.evaluate(() => window.scrollY)).toBe(SCROLLED);
    }

    // The page keeps room for its scrollbar, so it is narrower than the window.
    expect(
      await page.evaluate(() => {
        const root = document.documentElement;
        return root.scrollWidth - root.getBoundingClientRect().width;
      }),
    ).toBe(0);
    const seen = await page.evaluate(() => window.places());
    expect(seen.map(([name]) => name).toSorted()).toEqual(Object.keys(LANDMARKS).toSorted());
    expect(seen.filter(([, at]) => at.length > 1 || at.includes("missing"))).toEqual([]);
  },
);
