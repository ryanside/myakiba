import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from "bun:test";
import { chromium } from "playwright";
import type { Browser, Page } from "playwright";
import { serveHarness } from "./serve";

setDefaultTimeout(120_000);

let server: Awaited<ReturnType<typeof serveHarness>>;
let browser: Browser;

beforeAll(async () => {
  server = await serveHarness("fill-menu");
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser.close();
  await server.stop();
});

function takesClicks(element: Element): boolean {
  const box = element.getBoundingClientRect();
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  const points: [number, number][] = [
    [x, y],
    [x, box.top + 1],
    [x, box.bottom - 1],
    [box.left + 1, y],
    [box.right - 1, y],
  ];
  return points.every(([left, top]) => {
    const hit = document.elementFromPoint(left, top);
    return hit !== null && element.contains(hit);
  });
}

async function openField(page: Page, trigger: string, field: "Shop" | "Tags") {
  await page.goto(server.href);
  await page.getByRole("button", { name: trigger }).click();
  await page.getByRole("dialog", { name: "Fill all" }).getByRole("button", { name: field }).click();
  const id = `fill-${field.toLowerCase()}`;
  await page.waitForFunction((focused) => document.activeElement?.id === focused, id);
  // An open suggestion list hides the rest of the page from role queries, so the button goes by selector.
  return { input: page.locator(`#${id}`), fill: page.locator('button[type="submit"]') };
}

async function typeUntilSuggested(page: Page, typed: string, suggestions: number) {
  await page.keyboard.type(typed);
  const options = page.getByRole("option");
  await options.nth(suggestions - 1).waitFor();
  return options;
}

const filled = (page: Page, value: string) =>
  page.getByTestId("filled").getByText(value, { exact: true }).waitFor();

describe.each(["Fill from the top", "Fill from the bottom"])("%s", (trigger) => {
  test("with Shop suggestions open, a click on the Fill button fills what was typed", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { fill } = await openField(page, trigger, "Shop");
    await typeUntilSuggested(page, "Am", 2);

    expect(await fill.evaluate(takesClicks)).toBe(true);
    await fill.click();
    await filled(page, "shop: Am");
    await page.close();
  });

  test("with Shop suggestions open, a click on a suggestion picks it", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { input, fill } = await openField(page, trigger, "Shop");
    const options = await typeUntilSuggested(page, "Am", 2);

    expect(await options.allTextContents()).toEqual(["Amazon Japan", "AmiAmi"]);
    const suggestions = await options.all();
    const reached = suggestions.map((option) => option.evaluate(takesClicks));
    expect(await Promise.all(reached)).toEqual([true, true]);
    await options.nth(1).click();
    expect(await input.inputValue()).toBe("AmiAmi");
    await fill.click();
    await filled(page, "shop: AmiAmi");
    await page.close();
  });

  test("with Tags suggestions open, a click on the Fill button fills the tags already added", async () => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const { fill } = await openField(page, trigger, "Tags");
    await page.keyboard.type("Prototype");
    await page.keyboard.press("Enter");
    await typeUntilSuggested(page, "Pr", 2);

    expect(await fill.evaluate(takesClicks)).toBe(true);
    await fill.click();
    await filled(page, "tags: Prototype");
    await page.close();
  });
});

test("in a short window, eight Shop suggestions leave the menu's trigger and its Fill button clear", async () => {
  const page = await browser.newPage({ viewport: { width: 900, height: 560 } });
  await openField(page, "Fill from the top", "Shop");
  await typeUntilSuggested(page, "A", 8);
  const trigger = page.locator("button", { hasText: "Fill from the top" });

  expect(await trigger.evaluate(takesClicks)).toBe(true);
  await trigger.click();
  await page.locator('[aria-label="Fill all"]').waitFor({ state: "hidden" });

  const { fill } = await openField(page, "Fill from the top", "Shop");
  await typeUntilSuggested(page, "A", 8);
  expect(await fill.evaluate(takesClicks)).toBe(true);
  await fill.click();
  await filled(page, "shop: A");
  await page.close();
});

test("in the Tags field, a long tag wraps inside its own chip", async () => {
  const page = await browser.newPage({ viewport: { width: 360, height: 740 } });
  await openField(page, "Fill from the top", "Tags");
  for (const tag of ["W".repeat(50), "a tag that runs on over more than one line of it"]) {
    await page.keyboard.type(tag);
    await page.keyboard.press("Enter");
  }

  const overflows = await page
    .getByRole("dialog", { name: "Fill all" })
    .locator('[data-slot="badge"]')
    .evaluateAll((chips) =>
      chips.map((chip) => {
        const box = chip.getBoundingClientRect();
        const text = chip.querySelector("span")?.getBoundingClientRect();
        return !text || text.top < box.top || text.bottom > box.bottom || text.right > box.right;
      }),
    );
  expect(overflows).toEqual([false, false]);
  await page.close();
});
