import { afterAll, beforeAll, expect, setDefaultTimeout } from "bun:test";
import { chromium } from "playwright";
import type { Locator, Page } from "playwright";
import { testIn } from "./browser-test";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

const test = testIn(chromium, 60_000);

let server: Awaited<ReturnType<typeof serveHarness>>;

beforeAll(async () => {
  server = await serveHarness("dead-gaps");
});

afterAll(async () => {
  await server.stop();
});

type Gap = { readonly between: string; readonly points: readonly (readonly [number, number])[] };

const HOLD_PAST_PRESS_ANIMATION_MS = 200;

function gapsBetweenNeighbors(list: Element): Gap[] {
  const controls = [...list.querySelectorAll("a, button:not(:disabled)")].map((element) => ({
    name: element.getAttribute("aria-label") ?? element.textContent ?? "",
    box: element.getBoundingClientRect(),
  }));
  return controls.flatMap(({ name, box }) => {
    const inRow = controls
      .filter((other) => other.box.left >= box.right && Math.abs(other.box.top - box.top) < 2)
      .toSorted((one, two) => one.box.left - two.box.left)[0];
    const below = controls
      .filter(
        (other) =>
          other.box.top >= box.bottom &&
          Math.min(other.box.right, box.right) - Math.max(other.box.left, box.left) > 4,
      )
      .toSorted((one, two) => one.box.top - two.box.top)[0];
    const shares = [0.1, 0.45, 0.55, 0.9];
    const gaps: Gap[] = [];
    if (inRow && inRow.box.left - box.right < 32) {
      const y = box.top + box.height / 2;
      const width = inRow.box.left - box.right;
      gaps.push({
        between: `${name} | ${inRow.name}`,
        points: shares.map((share) => [box.right + width * share, y] as const),
      });
    }
    if (below && below.box.top - box.bottom < 32) {
      const left = Math.max(below.box.left, box.left);
      const x = (left + Math.min(below.box.right, box.right)) / 2;
      const height = below.box.top - box.bottom;
      gaps.push({
        between: `${name} / ${below.name}`,
        points: shares.map((share) => [x, box.bottom + height * share] as const),
      });
    }
    return gaps;
  });
}

async function deadGaps(page: Page, list: Locator) {
  await page.evaluate(() => {
    document.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
        const target = event.target instanceof Element ? event.target.closest("a, button") : null;
        if (target) document.body.dataset.clicks = String(Number(document.body.dataset.clicks) + 1);
      },
      { capture: true },
    );
  });
  const gaps = await list.evaluate(gapsBetweenNeighbors);
  const dead: string[] = [];
  for (const { between, points } of gaps) {
    for (const [x, y] of points) {
      await page.evaluate(() => {
        document.body.dataset.clicks = "0";
      });
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.waitForTimeout(HOLD_PAST_PRESS_ANIMATION_MS);
      await page.mouse.up();
      await page.mouse.down();
      await page.mouse.up();
      if ((await page.evaluate(() => document.body.dataset.clicks)) !== "2") {
        dead.push(between);
        break;
      }
    }
  }
  return { gaps: gaps.length, dead };
}

test.each<[string, number]>([
  ["view toggle", 2],
  ["wrapped filter chips", 6],
  ["outlined toggles", 1],
  ["pagination", 4],
  ["line tabs", 2],
  ["calendar months", 8],
  ["calendar days", 2],
  ["homepage links", 1],
])(
  "a held click and a quick second one between two controls of the %s both reach one",
  async (browser, name, atLeast) => {
    const page = await browser.newPage({ viewport: { width: 1000, height: 800 } });
    await page.goto(server.href);
    const list = page.getByTestId(name);
    await list.waitFor();
    await page.evaluate(() => document.fonts.ready);
    const { gaps, dead } = await deadGaps(page, list);
    expect(gaps).toBeGreaterThanOrEqual(atLeast);
    expect(dead).toEqual([]);
    await page.close();
  },
);

test("a held click and a quick second one between two fields of the Fill menu both reach one", async (browser) => {
  const page = await browser.newPage({ viewport: { width: 1000, height: 1000 } });
  await page.goto(server.href);
  await page.getByRole("button", { name: "Fill", exact: true }).click();
  const list = page.locator("[data-fill-list]");
  await list.waitFor();
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map((animation) => animation.finished)),
  );
  const { gaps, dead } = await deadGaps(page, list);
  expect(gaps).toBeGreaterThanOrEqual(5);
  expect(dead).toEqual([]);
  await page.close();
});
