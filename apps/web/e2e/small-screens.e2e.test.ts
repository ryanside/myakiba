import { afterAll, beforeAll, describe, expect, setDefaultTimeout } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { SearchCommandData } from "@myakiba/contracts/search/schema";
import { chromium, firefox } from "playwright";
import type { Browser, Locator, Page } from "playwright";
import { testIn } from "./browser-test";
import { buildApp, session } from "./built-app";
import { ITEM_TITLE, LONG_LIST_TITLE, answer } from "./small-screens/backend";

setDefaultTimeout(120_000);

const out = mkdtempSync(path.join(tmpdir(), "small-screens-"));
let server: ReturnType<typeof Bun.serve>;

async function respond(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/api/auth/get-session") {
    return Response.json(request.headers.has("x-signed-out") ? null : session);
  }
  if (url.pathname.startsWith("/api/")) return await answer(url);
  if (url.pathname.startsWith("/pictures/")) return new Response("", { status: 404 });
  const file = Bun.file(path.join(out, url.pathname));
  const isFile = url.pathname !== "/" && (await file.exists());
  return new Response(isFile ? file : Bun.file(path.join(out, "index.html")));
}

beforeAll(() => {
  server = Bun.serve({ port: 0, fetch: respond });
  buildApp(out, server.url.origin);
});

afterAll(async () => {
  await server.stop(true);
  rmSync(out, { recursive: true, force: true });
});

const test = testIn(chromium, 60_000);
const testInFirefox = testIn(firefox, 60_000);

type Screen = {
  readonly width: number;
  readonly height?: number;
  readonly mouse?: boolean;
  readonly signedOut?: boolean;
  readonly before?: (page: Page) => Promise<void>;
};

async function open(browser: Browser, place: string, screen: Screen): Promise<Page> {
  const { width, height = 844, mouse = false, signedOut = false, before } = screen;
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: !mouse,
    isMobile: !mouse && browser.browserType() !== firefox,
    reducedMotion: "reduce",
    ...(signedOut && { extraHTTPHeaders: { "x-signed-out": "1" } }),
  });
  page.setDefaultTimeout(10_000);
  await before?.(page);
  await page.goto(new URL(place, server.url).href);
  await page.evaluate(() => document.fonts.ready);
  return page;
}

const hold = (api: string, until: Promise<true>) => async (page: Page) => {
  await page.route(api, async (route) => {
    await until;
    await route.continue();
  });
};

async function boxOf(element: Locator) {
  await element.waitFor();
  const box = await element.boundingBox();
  if (!box) throw new Error("The element is not shown");
  const { x: left, y: top, width, height } = box;
  return { left, top, width, height, right: left + width, bottom: top + height };
}
type Box = Awaited<ReturnType<typeof boxOf>>;
const middleOf = ({ top, height }: Box) => top + height / 2;
const isOneRow = (boxes: readonly Box[]) =>
  Math.max(...boxes.map(middleOf)) - Math.min(...boxes.map(middleOf)) < 3;

async function expectInWindow(page: Page, element: Locator): Promise<void> {
  const { left, top, right, bottom } = await boxOf(element);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  expect({
    left: left >= -0.5,
    top: top >= -0.5,
    right: right <= width + 0.5,
    bottom: bottom <= height + 0.5,
  }).toEqual({ left: true, top: true, right: true, bottom: true });
}

const pageWidth = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth);
const button = (page: Page, name: string | RegExp) =>
  page.getByRole("button", { name, exact: !(name instanceof RegExp) }).first();

const CHALLENGE = `window.turnstile = {
  render(element, options) {
    const frame = document.createElement("iframe");
    frame.title = "Challenge";
    frame.style.cssText = "width:100%;height:65px;border:0;display:block";
    element.append(frame);
    options["before-interactive-callback"]();
    return "widget";
  },
  remove() {},
};
window.onloadTurnstileCallback?.();`;

test.each(["login", "signup", "forgot-password"])(
  "/%s and its interactive challenge fit a 320 px screen",
  async (browser, place) => {
    const page = await open(browser, place, {
      width: 320,
      signedOut: true,
      before: async (opened) => {
        await opened.route("https://challenges.cloudflare.com/**", (route) =>
          route.fulfill({ contentType: "text/javascript", body: CHALLENGE }),
        );
      },
    });
    await expectInWindow(page, page.locator('iframe[title="Challenge"]'));
    await expectInWindow(page, page.getByRole("textbox", { name: "Email" }));
    await expectInWindow(page, page.locator('button[type="submit"]'));
    expect(await pageWidth(page)).toBe(320);
  },
);

const EDGE_GAP = 16;
const NEIGHBOUR_GAP = 24;
const kpiTexts = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(String.raw`.\@container\/kpi`)].flatMap((card) => {
      const amount = [...card.querySelectorAll("p")].find((line) =>
        line.className.includes("display"),
      );
      if (!amount) return [];
      const range = document.createRange();
      range.selectNodeContents(amount);
      const { left, right, top } = range.getBoundingClientRect();
      return [{ left, right, row: Math.round(top) }];
    }),
  );

describe("a seven-digit amount keeps clear of its neighbour and the screen's edge", () => {
  test.each(
    ["dashboard", "dashboard?tab=monthly", "collection", "orders"].flatMap((place) =>
      [320, 390, 1024].map((width) => [place, width] as const),
    ),
  )("on /%s at %d px", async (browser, place, width) => {
    const page = await open(browser, place, { width });
    await page.getByText("$1,246,515.00").nth(1).waitFor();
    const texts = await kpiTexts(page);
    expect(texts).toHaveLength(4);
    const cut = texts.filter(({ right, row }, index) => {
      const next = texts[index + 1];
      return next?.row === row ? right > next.left - NEIGHBOUR_GAP : right > width - EDGE_GAP;
    });
    expect(cut).toEqual([]);
  });
});

test.each([320, 390, 1024, 1440])(
  "at %d px the Dashboard's figures are as tall as their skeleton",
  async (browser, width) => {
    const held = Promise.withResolvers<true>();
    const page = await open(browser, "dashboard", {
      width,
      before: hold("**/api/dashboard", held.promise),
    });
    const group = page.locator('[data-slot="tabs-content"] > div').first();
    await group.locator('[data-slot="skeleton"]').first().waitFor();
    const { height } = await boxOf(group);
    held.resolve(true);
    await page.getByText("$1,246,515.00").nth(1).waitFor();
    const loaded = await boxOf(group);
    expect(loaded.height).toBe(height);
  },
);

const chartLabels = async (page: Page) => {
  const labels = page.locator(".recharts-xAxis-tick-labels text");
  await labels.first().waitFor();
  return await labels.evaluateAll((shown) =>
    shown.map((label) => {
      const { left, right } = label.getBoundingClientRect();
      return { month: label.textContent, left, right };
    }),
  );
};

test.each([320, 390, 768, 1024, 1100, 1280, 1440])(
  "at %d px the months under the Dashboard's chart do not overlap",
  async (browser, width) => {
    const page = await open(browser, "dashboard", { width });
    const labels = await chartLabels(page);
    const overlapping = labels.filter(({ left }, index) => left < (labels[index - 1]?.right ?? 0));
    expect(overlapping).toEqual([]);
    expect(labels.length).toBeGreaterThanOrEqual(4);
    if (width === 390 || width === 768 || width === 1440) expect(labels).toHaveLength(12);
  },
);

describe("the arrow that opens an Order from the table", () => {
  const arrow = (page: Page) => page.locator("tbody a[aria-label^='View']").nth(1);
  const opacity = (page: Page) => arrow(page).evaluate((link) => getComputedStyle(link).opacity);

  test("shows on a touch tablet", async (browser) => {
    const page = await open(browser, "orders", { width: 1024 });
    await arrow(page).waitFor();
    expect(await opacity(page)).toBe("1");
  });

  test("waits for the mouse on a desktop", async (browser) => {
    const page = await open(browser, "orders", { width: 1440, mouse: true });
    await arrow(page).waitFor();
    expect(await opacity(page)).toBe("0");
    await page.locator("tbody tr").first().hover();
    await page.waitForTimeout(300);
    expect(await opacity(page)).toBe("1");
  });
});

const CALENDAR = "calendar?month=12&year=2026";

test.each([320, 390, 600, 768, 1024, 1440])(
  "at %d px the Calendar's buttons stay beside or under its title, and keep their place as its months change and load",
  async (browser, width) => {
    const held = Promise.withResolvers<true>();
    const page = await open(browser, CALENDAR, {
      width,
      before: hold("**/api/calendar**", held.promise),
    });
    const title = page.getByRole("heading", { level: 1 });
    const controls = {
      month: page.getByRole("group", { name: "Select month" }),
      view: page.getByRole("tablist"),
      strip: page.getByRole("group", { name: "Months" }),
    };
    const places = async () => ({
      month: await boxOf(controls.month),
      view: await boxOf(controls.view),
      strip: await boxOf(controls.strip),
    });
    const loading = await places();
    expect(isOneRow([await boxOf(title), loading.month])).toBe(width >= 390);
    expect(isOneRow([loading.month, loading.view])).toBe(width >= 1440);

    held.resolve(true);
    await button(page, "December 2026, 2 releases").waitFor();
    expect(await places()).toEqual(loading);

    await button(page, "Previous month").click();
    await page.getByRole("heading", { name: "Next up in December" }).waitFor();
    expect(await places()).toEqual(loading);
    expect(await pageWidth(page)).toBe(width);
  },
);

test.each([320, 390])(
  "at %d px the Calendar's months fit beside each other, big enough to press, with its money on one line",
  async (browser, width) => {
    const page = await open(browser, CALENDAR, { width });
    await button(page, "December 2026, 2 releases").waitFor();
    const monthButtons = page.getByRole("group", { name: "Months" }).getByRole("button");
    const shownMonths = await monthButtons.all();
    const months = await Promise.all(shownMonths.map(boxOf));
    expect(Math.min(...months.map(({ height }) => height))).toBeGreaterThanOrEqual(44);
    expect(Math.max(...months.map(({ right }) => right))).toBeLessThanOrEqual(width - EDGE_GAP);
    expect(isOneRow(months.slice(0, 6))).toBe(true);
    expect(isOneRow(months.slice(6))).toBe(true);

    const shownAmounts = await page.locator("dd").all();
    const amounts = await Promise.all(shownAmounts.map(boxOf));
    expect(amounts).toHaveLength(2);
    expect(isOneRow(amounts)).toBe(true);
    expect(Math.max(...amounts.map(({ right }) => right))).toBeLessThanOrEqual(width - EDGE_GAP);
  },
);

test("at 320 px Calendar totals too long for one line take two", async (browser) => {
  const page = await open(browser, CALENDAR, {
    width: 320,
    before: async (opened) => {
      await opened.route("**/api/calendar/money**", (route) =>
        route.fulfill({
          json: { orderCount: 1, orderTotal: 12_345_678_901, unpaidCosts: 12_345_678_901 },
        }),
      );
    },
  });
  const unpaid = page.locator("dd").nth(1);
  await expectInWindow(page, unpaid);
});

test.each([320, 1024, 1440])(
  "at %d px the Calendar's year shows only whole covers",
  async (browser, width) => {
    const page = await open(browser, CALENDAR, { width });
    const month = button(page, "December 2026, 2 releases");
    await month.waitFor();
    const row = await month.locator("span[aria-hidden]").evaluate((covers) => {
      const { bottom, right } = covers.getBoundingClientRect();
      const shown = [...covers.children].flatMap((cover) => {
        const box = cover.getBoundingClientRect();
        return box.width > 0 && box.top < bottom ? [box] : [];
      });
      return {
        shown: shown.length,
        cut: shown.filter((box) => box.right > right || box.bottom > bottom).length,
      };
    });
    expect(row).toEqual({ shown: width === 320 ? 0 : 4, cut: 0 });
  },
);

test.each([320, 390])(
  "at %d px the Calendar puts two cards side by side though their dates differ, each under its own",
  async (browser, width) => {
    const page = await open(browser, CALENDAR, { width });
    const cards = page.locator("ol li li");
    await cards.nth(1).waitFor();
    expect(isOneRow(await Promise.all([cards.nth(0), cards.nth(1)].map(boxOf)))).toBe(true);
    const captions = page.locator("ol li li > p");
    const shown = await captions.allInnerTexts();
    expect(shown).toHaveLength(2);
    expect(new Set(shown).size).toBe(2);
    await expectInWindow(page, captions.nth(1));
  },
);

test.each([768, 1280])(
  "at %d px a finger has 44 px for each of the Calendar's days",
  async (browser, width) => {
    const page = await open(browser, CALENDAR, { width });
    const days = page.getByRole("group", { name: "Days" }).getByRole("button");
    await days.nth(1).waitFor();
    const [tenth, eleventh] = await Promise.all([boxOf(days.nth(0)), boxOf(days.nth(1))]);
    expect(eleventh.left - tenth.left).toBeGreaterThanOrEqual(44);
    expect(await pageWidth(page)).toBe(width);
  },
);

test.each([375, 1280])(
  "at %d px a Calendar order shows its whole title and its badges on one line",
  async (browser, width) => {
    const page = await open(browser, `${CALENDAR}&view=orders`, { width });
    const title = page.getByRole("heading", { name: "Saya and Kurisu" });
    await title.waitFor();
    const hidden = await title.evaluate((element) => element.scrollHeight - element.clientHeight);
    expect(hidden).toBe(0);
    const card = page.locator("ol li li");
    const badges = ["Shipped", "Unpaid"].map((name) => card.getByText(name, { exact: true }));
    expect(isOneRow(await Promise.all(badges.map(boxOf)))).toBe(true);
    await expectInWindow(page, card.getByText(/401\.00/u));
  },
);

test.each([320, 390, 700, 768, 1024, 1440])(
  "at %d px a List's description has room, and its header loads in place",
  async (browser, width) => {
    const held = Promise.withResolvers<true>();
    const page = await open(browser, "lists/list-1", {
      width,
      before: hold("**/api/lists/list-1", held.promise),
    });
    const edit = button(page, "Edit");
    const loading = await boxOf(edit);
    held.resolve(true);
    await page.getByRole("heading", { name: "Miku 2" }).waitFor();
    const { left, top } = await boxOf(edit);
    expect({ left, top }).toEqual({ left: loading.left, top: loading.top });
    if (width < 700) return;
    const { width: shown } = await boxOf(page.getByText("Everything I still want"));
    expect(shown).toBeGreaterThan(240);
  },
);

const fieldSizes = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll("input, textarea, select")]
      .filter(
        (field) =>
          field.getClientRects().length > 0 &&
          !field.matches("[type=checkbox], [type=radio], [aria-hidden=true]"),
      )
      .map((field) => Number.parseFloat(getComputedStyle(field).fontSize)),
  );

type FieldCase = {
  readonly place: string;
  readonly field: string;
  readonly mousePx: number;
  readonly widths?: readonly number[];
  readonly show?: (page: Page) => Promise<void>;
};
const FIELDS: readonly FieldCase[] = [
  { place: "analytics/artists", field: "the search", mousePx: 13 },
  { place: "calendar", field: "the year", mousePx: 22 },
  {
    place: "settings",
    field: "the search",
    mousePx: 13,
    show: (page) => page.getByRole("searchbox", { name: "Search settings" }).waitFor(),
  },
  {
    place: "dashboard",
    field: "Cmd+K",
    mousePx: 16,
    show: (page) => button(page, "Search").click(),
  },
  {
    place: "orders/order-1",
    field: "a cell editor",
    mousePx: 13,
    show: (page) => button(page, /edit shop/i).click(),
  },
  {
    place: "orders",
    field: "the table's fees",
    mousePx: 12,
    widths: [1024],
    show: async (page) => {
      await button(page, "$100.01").click();
      await page.getByLabel("Taxes").first().waitFor();
    },
  },
  {
    place: "orders",
    field: "the Filters search",
    mousePx: 13,
    show: (page) => button(page, "Filters").click(),
  },
  {
    place: "orders?totalMin=100",
    field: "a filter's amounts",
    mousePx: 13,
    show: (page) => button(page, /^Edit filter Total/).click(),
  },
  {
    place: "orders/order-1",
    field: "a date picker's month and year",
    mousePx: 13,
    show: async (page) => {
      await button(page, /edit order date/i).click();
      await page.getByRole("combobox", { name: /month/i }).waitFor();
    },
  },
  {
    place: "lists/list-1",
    field: "the List form",
    mousePx: 13,
    show: async (page) => {
      await page.getByRole("heading", { name: "Miku 2" }).waitFor();
      await button(page, "Edit").click();
      await page.getByRole("textbox", { name: "Description" }).waitFor();
    },
  },
];

describe("a field a finger can focus is 16 px or more, so iOS does not zoom", () => {
  test.each(
    FIELDS.flatMap(({ field, widths = [390, 1024], ...shown }) =>
      widths.map((width) => [`${field} of /${shown.place}`, width, shown] as const),
    ),
  )("%s at %d px", async (browser, _name, width, { place, mousePx, show }) => {
    const touch = await open(browser, place, { width });
    await touch.locator("#main-content h1").first().waitFor();
    await show?.(touch);
    const sizes = await fieldSizes(touch);
    expect(sizes.length).toBeGreaterThan(0);
    expect(sizes.filter((size) => size < 16)).toEqual([]);
    if (width < 1024) return;

    const mouse = await open(browser, place, { width, mouse: true });
    await mouse.locator("#main-content h1").first().waitFor();
    await show?.(mouse);
    expect(await fieldSizes(mouse)).toContain(mousePx);
  });

  test("and an Order's title keeps its own larger size", async (browser) => {
    const page = await open(browser, "orders/order-1", { width: 1024 });
    await button(page, /edit order title/i).click();
    expect(await fieldSizes(page)).toContain(24);
  });
});

const filtersSheet = (page: Page) => page.locator('[data-slot="sheet-content"]');
const filtersPopover = (page: Page) => page.locator('[data-slot="popover-content"]').first();

async function openFilter(page: Page, title: string): Promise<void> {
  await button(page, "Filters").click();
  await page.getByRole("option", { name: title, exact: true }).click();
  await page.getByRole("heading", { name: title, exact: true }).waitFor();
}
const filtersIn = (page: Page) => Object.fromEntries(new URL(page.url()).searchParams);

const SHEETS: [place: string, width: number, height: number, field: string, done: string][] = [
  ["orders", 320, 568, "Total", "Show 2,000 orders"],
  ["orders", 390, 844, "Total", "Show 2,000 orders"],
  ["orders", 844, 390, "Total", "Show 2,000 orders"],
  ["collection", 390, 844, "Price", "Show 2,000 items"],
];

test.each(SHEETS)(
  "the Filters sheet of /%s at %d by %d keeps one height, and a finger hits each row",
  async (browser, place, width, height, field, done) => {
    const page = await open(browser, place, { width, height });
    await button(page, "Filters").click();
    const fields = await boxOf(filtersSheet(page));
    await expectInWindow(page, filtersSheet(page));
    expect(fields.height).toBeCloseTo(Math.min(512, height * 0.85), 0);
    const options = await page.getByRole("option").all();
    const rows = await Promise.all(options.map(boxOf));
    expect(Math.min(...rows.map((row) => row.height))).toBeGreaterThanOrEqual(44);
    expect(await page.evaluate(() => document.activeElement?.tagName)).toBe("DIV");

    await page.getByRole("option", { name: field, exact: true }).click();
    await page.getByLabel("Min").waitFor();
    expect(await boxOf(filtersSheet(page))).toEqual(fields);
    await expectInWindow(page, page.getByRole("button", { name: "Back to all filters" }));
    await page.getByLabel("Min").fill("12");
    await button(page, done).click();
    await filtersSheet(page).waitFor({ state: "detached" });
    expect(Object.values(filtersIn(page))).toEqual(["1200"]);
  },
);

test.each([1024, 1440])(
  "at %d px the Filters menu stays in place while the first chip and more rows appear",
  async (browser, width) => {
    const page = await open(browser, "orders", { width, mouse: true });
    await openFilter(page, "Shop");
    const before = await boxOf(filtersPopover(page));
    const list = page.locator("table").first();
    const { top } = await boxOf(list);

    for (const shop of ["AmiAmi", "Mandarake", "Solaris Japan", "HobbyLink Japan"])
      await page.getByRole("option", { name: shop }).click();
    await button(page, /^Edit filter Shop: AmiAmi, Mandarake, Solaris Japan, Hobby/).waitFor();

    const moved = await boxOf(list);
    expect(moved.top).toBeGreaterThan(top);
    expect(await boxOf(filtersPopover(page))).toEqual(before);
  },
);

test.each(["orders", "collection"])(
  "the Filters menu of /%s fits under its button in a low window, and its list scrolls to the end",
  async (browser, place) => {
    const page = await open(browser, place, { width: 1280, height: 560, mouse: true });
    await button(page, "Filters").click();
    await expectInWindow(page, filtersPopover(page));

    await page.keyboard.press("End");
    await expectInWindow(page, page.getByRole("option").last());
    expect(await page.evaluate(() => window.scrollY)).toBe(0);

    await page.keyboard.press("Escape");
    await openFilter(page, "Release Date");
    await expectInWindow(page, filtersPopover(page));
    await expectInWindow(page, page.getByLabel("To", { exact: true }));
  },
);

test("a chip's editor stays in place while its chip grows onto the next line", async (browser) => {
  const shops = JSON.stringify(["AmiAmi", "HobbyLink Japan"]);
  const page = await open(browser, `orders?totalMin=100&shop=${shops}`, {
    width: 768,
    mouse: true,
  });
  const chip = button(page, /^Edit filter Total/);
  const { top } = await boxOf(chip);
  await chip.click();
  const before = await boxOf(filtersPopover(page));

  await page.getByLabel("Max").fill("123456789");
  await page.keyboard.press("Enter");
  await button(page, /^Edit filter Total: .* – /).waitFor();

  const wrapped = await boxOf(chip);
  expect(wrapped.top).toBeGreaterThan(top);
  expect(await boxOf(filtersPopover(page))).toEqual(before);
});

test.each([390, 1024])(
  "at %d px a day picked in a filter's calendar leaves the filter open",
  async (browser, width) => {
    const page = await open(browser, "orders", { width });
    await openFilter(page, "Order Date");
    const from = page.getByLabel("From", { exact: true });

    await from.click();
    await page
      .getByRole("grid")
      .getByRole("button", { name: /\b12th\b/ })
      .click();
    await page.waitForURL(/orderDateStart=\d{4}-\d{2}-12/u);
    await page.getByRole("heading", { name: "Order Date" }).waitFor();

    await page.getByRole("grid").waitFor({ state: "detached" });
    await from.click();
    await page.getByRole("grid").waitFor();
    await page.keyboard.press("Escape");
    await page.getByRole("grid").waitFor({ state: "detached" });
    expect(await page.getByRole("heading", { name: "Order Date" }).isVisible()).toBe(true);
  },
);

test("a typed amount filters when a click outside closes the menu", async (browser) => {
  const page = await open(browser, "orders", { width: 1024, mouse: true });
  await openFilter(page, "Total");
  await page.keyboard.type("45.5");
  expect(filtersIn(page)).toEqual({});

  await page.getByRole("heading", { name: "Orders", level: 1 }).click();

  await filtersPopover(page).waitFor({ state: "detached" });
  await button(page, "Edit filter Total: $45.50 or more").waitFor();
  expect(filtersIn(page)).toEqual({ totalMin: "4550" });
});

describe("a click while a typed amount waits reaches what it is on, before the page moves", () => {
  async function typeWideAmount(page: Page): Promise<void> {
    await button(page, /^Edit filter Total/).click();
    await page.getByLabel("Max").fill("1234567");
  }
  async function pressSlowly(page: Page, target: Locator): Promise<void> {
    await target.hover();
    await page.mouse.down();
    await page.waitForTimeout(150);
    await page.mouse.up();
  }
  const start = "orders?totalMin=100&orderDateStart=2026-01-02";

  const CHIPS: [title: string, left: Record<string, string>][] = [
    ["Total", { orderDateStart: "2026-01-02" }],
    ["Order Date", { totalMin: "100", totalMax: "123456700" }],
  ];
  test.each(CHIPS)("the × of the %s chip", async (browser, title, left) => {
    const page = await open(browser, start, { width: 1280, mouse: true });
    await typeWideAmount(page);
    await pressSlowly(page, button(page, new RegExp(`^Remove filter ${title}`)));
    await button(page, new RegExp(`^Remove filter ${title}`)).waitFor({ state: "detached" });
    await page.waitForTimeout(300);
    expect(filtersIn(page)).toEqual(left);
  });

  test("the × of a chip under a finger", async (browser) => {
    const page = await open(browser, start, { width: 1024 });
    await typeWideAmount(page);
    await button(page, /^Remove filter Total/).tap();
    await button(page, /^Remove filter Total/).waitFor({ state: "detached" });
    await page.waitForTimeout(600);
    expect(filtersIn(page)).toEqual({ orderDateStart: "2026-01-02" });
  });

  test("an order's checkbox", async (browser) => {
    const page = await open(browser, "orders", { width: 1280, mouse: true });
    await openFilter(page, "Total");
    await page.keyboard.type("1");
    const order = page.getByRole("checkbox", { name: /^Select (?!all)/ }).nth(3);
    await pressSlowly(page, order);
    await button(page, /^Edit filter Total/).waitFor();
    expect(await order.isChecked()).toBe(true);
  });

  test("Clear", async (browser) => {
    const page = await open(browser, "orders", { width: 1280, mouse: true });
    await openFilter(page, "Total");
    await page.keyboard.type("45");
    await pressSlowly(page, button(page, "Clear"));
    await page.waitForFunction(
      () => document.querySelector<HTMLInputElement>('[data-slot="mask-input"]')?.value === "",
    );
    expect(filtersIn(page)).toEqual({});
  });
});

const BARS: [place: string, width: number, height: number][] = [
  ["orders", 320, 568],
  ["orders", 390, 844],
  ["orders", 844, 390],
  ["collection", 320, 568],
  ["collection", 390, 844],
  ["orders/order-1", 320, 568],
  ["lists/list-1", 320, 568],
  ["lists/list-1", 390, 844],
  ["orders", 1440, 900],
  ["collection", 1024, 768],
];

describe("the selection bar", () => {
  test.each(BARS)("of /%s at %d by %d", async (browser, place, width, height) => {
    const page = await open(browser, place, { width, height });
    await page
      .getByRole("checkbox", { name: /^Select (?!all)/ })
      .first()
      .click();
    const toolbar = page.getByRole("toolbar").filter({ hasText: "selected" });
    await expectInWindow(page, toolbar);
    const bar = await boxOf(toolbar);
    const count = await boxOf(toolbar.locator('[data-slot="action-bar-selection"]'));
    const clear = await boxOf(toolbar.getByRole("button", { name: "Clear selection" }));
    const items = await toolbar.getByRole("group").getByRole("button").all();
    const actions = await Promise.all(items.map(boxOf));
    const separators = await toolbar.locator('[data-slot="action-bar-separator"]:visible').count();

    expect(isOneRow([count, clear])).toBe(true);
    expect(count.left - bar.left).toBeLessThan(12);
    expect(bar.right - clear.right).toBeLessThan(20);
    if (isOneRow([count, ...actions])) {
      expect(separators).toBe(2);
      expect(clear.left).toBeGreaterThan(Math.max(...actions.map(({ right }) => right)));
    } else {
      expect(separators).toBe(0);
      expect(Math.min(...actions.map(({ top }) => top))).toBeGreaterThanOrEqual(count.bottom);
    }

    const reach = 11.5;
    const hits = await page.evaluate(
      (points) =>
        points.map(([x, y]) =>
          document.elementFromPoint(x, y)?.closest("button")?.getAttribute("aria-label"),
        ),
      [-reach, reach].flatMap((by): [number, number][] => [
        [clear.left + clear.width / 2 + by, middleOf(clear)],
        [clear.left + clear.width / 2, middleOf(clear) + by],
      ]),
    );
    expect(hits).toEqual(hits.map(() => "Clear selection"));
  });

  const selectOne = async (page: Page) => {
    await page
      .getByRole("checkbox", { name: /^Select (?!all)/ })
      .first()
      .press("Space");
    return page.getByRole("toolbar").filter({ hasText: "selected" });
  };

  testInFirefox("never wraps its Clear selection button at any width", async (browser) => {
    const page = await open(browser, "orders/order-1", { width: 700, mouse: true });
    const toolbar = await selectOne(page);
    const count = toolbar.locator('[data-slot="action-bar-selection"]');
    const clear = toolbar.getByRole("button", { name: "Clear selection" });
    const wrapped: string[] = [];
    for (const padding of [8, 8.25, 8.5, 8.75]) {
      await count.evaluate((element, left) => {
        element.style.paddingLeft = `${left}px`;
      }, padding);
      for (let width = 430; width <= 480; width += 1) {
        await page.setViewportSize({ width, height: 844 });
        const boxes = [await boxOf(count), await boxOf(clear)];
        if (!isOneRow(boxes)) wrapped.push(`${width} px, padding ${padding} px`);
      }
    }
    expect(wrapped).toEqual([]);
  });

  test("goes back to one row when its font arrives and it fits", async (browser) => {
    const fonts = Promise.withResolvers<true>();
    const page = await browser.newPage({ viewport: { width: 1440, height: 844 } });
    await hold("**/*.woff2", fonts.promise)(page);
    await page.goto(new URL("orders", server.url).href, { waitUntil: "commit" });
    const widerFallback = await page.addStyleTag({
      content: '[role="toolbar"] { letter-spacing: 2px }',
    });
    const toolbar = await selectOne(page);
    const isStacked = () => toolbar.evaluate((bar) => Object.hasOwn(bar.dataset, "stacked"));
    let width = 1440;
    while (width > 700 && !(await isStacked())) {
      width -= 1;
      await page.setViewportSize({ width, height: 844 });
    }
    expect(await isStacked()).toBe(true);
    const oneRow = page.waitForFunction(
      () => !document.querySelector('[role="toolbar"][data-stacked]'),
    );
    await widerFallback.evaluate((style) => (style as HTMLStyleElement).remove());
    fonts.resolve(true);
    await oneRow;
  });

  test("is one row where it fits", async (browser) => {
    const page = await open(browser, "orders", { width: 1440, mouse: true });
    await page
      .getByRole("checkbox", { name: /^Select (?!all)/ })
      .first()
      .click();
    const { height } = await boxOf(page.getByRole("toolbar").filter({ hasText: "selected" }));
    expect(height).toBeLessThan(50);
  });
});

const TOUCH_SCREENS: [width: number, height: number][] = [
  [844, 390],
  [390, 844],
  [320, 568],
];

describe("Cmd+K", () => {
  const NOTHING_FOUND: SearchCommandData = {
    itemResults: [],
    characterResults: [],
    orderResults: [],
    listResults: [],
  };
  const search = async (page: Page) => {
    await button(page, "Search").click();
    await page.getByRole("combobox").fill("frieren");
    await page.getByRole("option", { name: "View all items" }).waitFor();
  };

  test.each(TOUCH_SCREENS)("fits %d by %d, its box in sight", async (browser, width, height) => {
    const page = await open(browser, "dashboard", { width, height });
    await search(page);
    await expectInWindow(page, page.getByRole("dialog"));
    await expectInWindow(page, page.getByRole("combobox"));
    const last = page.getByRole("option").last();
    await last.scrollIntoViewIfNeeded();
    await expectInWindow(page, last);
  });

  test.each([320, 390, 1280])("at %d px a long name keeps its row even", async (browser, width) => {
    const orders = ["Miku", "Miku ".repeat(40).trim()].map((name, index) => ({
      orderId: `order-${index}`,
      orderTitle: name,
      itemImages: [],
      shop: name,
      status: "Shipped" as const,
      paid: false,
    }));
    const page = await open(browser, "dashboard", {
      width,
      before: async (opened) => {
        await opened.route("**/api/search/command?search=frieren", (route) =>
          route.fulfill({ json: { searchData: { ...NOTHING_FOUND, orderResults: orders } } }),
        );
      },
    });
    await button(page, "Search").click();
    await page.getByRole("combobox").fill("frieren");
    const rows = page.getByRole("option", { name: /Unpaid$/u });
    await rows.nth(1).waitFor();
    const [short, long] = [await boxOf(rows.nth(0)), await boxOf(rows.nth(1))];
    expect(long.height).toBe(short.height);
    const badge = await boxOf(rows.nth(1).getByText("Unpaid", { exact: true }));
    expect(badge.right).toBeLessThanOrEqual(long.right);
  });

  test("keeps its search box in place whatever the search finds", async (browser) => {
    const page = await open(browser, "dashboard", {
      width: 1440,
      height: 900,
      mouse: true,
      before: async (opened) => {
        await opened.route("**/api/search/command?search=zzz", (route) =>
          route.fulfill({ json: { searchData: NOTHING_FOUND } }),
        );
      },
    });
    await button(page, "Search").click();
    const box = page.getByRole("combobox");
    await page.getByRole("option", { name: "Add items" }).waitFor();
    const empty = await boxOf(box);

    await box.fill("frieren");
    await page.getByRole("option", { name: "View all items" }).waitFor();
    expect(await boxOf(box)).toEqual(empty);

    await box.fill("zzz");
    await page.getByText("No results found.").waitFor();
    expect(await boxOf(box)).toEqual(empty);
  });

  test("keeps its results while it fades out, and Cmd+K then opens it empty", async (browser) => {
    const page = await open(browser, "dashboard", { width: 1440, height: 900, mouse: true });
    await search(page);
    await page.evaluate(() =>
      document.documentElement.style.setProperty("--motion-modal-out", "5s"),
    );

    await page.keyboard.press("Escape");
    await page.locator("[data-slot=dialog-content][data-closed]").waitFor();
    expect(await page.getByText("View all items").isVisible()).toBe(true);

    await page.keyboard.press("Control+k");
    await page.locator("[data-slot=dialog-content][data-open]").waitFor();
    expect(await page.getByRole("combobox").inputValue()).toBe("");
  });
});

describe("an edit form in a landscape phone keeps its buttons in sight and scrolls", () => {
  const LANDSCAPE_PHONES: [width: number, height: number][] = [
    [844, 390],
    [667, 331],
  ];
  const reach = async (page: Page, submit: string, lastField: Locator) => {
    const dialog = page.getByRole("dialog");
    await expectInWindow(page, dialog.getByRole("button", { name: submit }));
    await expectInWindow(page, dialog.getByRole("button", { name: "Cancel" }));
    await lastField.scrollIntoViewIfNeeded();
    await expectInWindow(page, lastField);
    await expectInWindow(page, dialog.getByRole("button", { name: submit }));
  };

  test.each(LANDSCAPE_PHONES)("Edit Item at %d by %d", async (browser, width, height) => {
    const page = await open(browser, "collection", { width, height });
    await button(page, "Edit item").click();
    await reach(page, "Update", page.getByLabel("Tags"));
  });

  test.each(LANDSCAPE_PHONES)("Edit Order at %d by %d", async (browser, width, height) => {
    const page = await open(browser, "orders", { width, height });
    await button(page, "Edit order").click();
    await reach(page, "Update", page.getByLabel("Miscellaneous"));
  });

  test.each([
    ["collection", "Edit item", "Tags"],
    ["orders", "Edit order", "Miscellaneous"],
  ])("a long title in /%s leaves room for the fields", async (browser, place, edit, field) => {
    const page = await open(browser, place, {
      width: 568,
      height: 250,
      before: async (opened) => {
        await opened.route(`**/api/${place}**`, async (route) => {
          const response = await route.fetch();
          const text = await response.text();
          const long = ITEM_TITLE.repeat(12);
          await route.fulfill({
            response,
            body: text.replaceAll(/"(?:Item 0|Order 1)/gu, `"${long} `),
          });
        });
      },
    });
    await button(page, edit).click();
    const dialog = page.getByRole("dialog");
    const input = page.getByLabel(field);
    await input.scrollIntoViewIfNeeded();
    await expectInWindow(page, input);
    const { height } = await boxOf(dialog.locator('[data-slot="sheet-header"] + div'));
    expect(height).toBeGreaterThan(100);
    await dialog.getByRole("button", { name: "Update" }).scrollIntoViewIfNeeded();
    await expectInWindow(page, dialog.getByRole("button", { name: "Update" }));
  });

  test.each(LANDSCAPE_PHONES)("Merge Orders at %d by %d", async (browser, width, height) => {
    const page = await open(browser, "orders", { width, height });
    const rows = page.getByRole("checkbox", { name: /^Select (?!all)/ });
    await rows.first().click();
    await rows.nth(1).click();
    await page.getByRole("toolbar").getByRole("button").first().click();
    await reach(page, "Merge", page.getByLabel("Miscellaneous"));
  });
});

describe("a dialog taller than a landscape phone stays in the window and scrolls to its end", () => {
  const reachEnd = async (page: Page, last: string) => {
    const dialog = page.getByRole("dialog");
    await expectInWindow(page, dialog);
    await dialog.getByRole("button", { name: last }).scrollIntoViewIfNeeded();
    await expectInWindow(page, dialog.getByRole("button", { name: last }));
    await dialog.getByRole("heading").first().scrollIntoViewIfNeeded();
    await expectInWindow(page, dialog.getByRole("heading").first());
  };

  test("Add to List", async (browser) => {
    const page = await open(browser, "orders/order-1", { width: 667, height: 331 });
    await button(page, "Add to List").click();
    await page.getByText(LONG_LIST_TITLE).first().waitFor();
    await reachEnd(page, "Save");
  });

  const assignToNewOrder = async (browser: Browser, screen: Screen) => {
    const page = await open(browser, "collection", screen);
    await page
      .getByRole("checkbox", { name: /^Select (?!all)/ })
      .first()
      .press("Space");
    await page.getByRole("toolbar").getByRole("button", { name: "Assign Order" }).click();
    await page.getByRole("radio", { name: "New Order" }).click();
    await page.getByLabel("Miscellaneous").waitFor();
    return page;
  };

  test.each([
    [320, 568],
    [390, 844],
    [1280, 600],
  ])("Assign Order at %d by %d shows its button at once", async (browser, width, height) => {
    const page = await assignToNewOrder(browser, { width, height, mouse: width === 1280 });
    const dialog = page.getByRole("dialog");
    await expectInWindow(page, dialog.getByRole("button", { name: "Assign" }));
    expect(await dialog.evaluate((box) => box.scrollHeight - box.clientHeight)).toBe(0);
    await page.getByLabel("Miscellaneous").scrollIntoViewIfNeeded();
    await expectInWindow(page, page.getByLabel("Miscellaneous"));
  });

  test("Assign Order", async (browser) => {
    await reachEnd(await assignToNewOrder(browser, { width: 667, height: 331 }), "Assign");
  });

  test("Assign Order to an existing one", async (browser) => {
    const page = await assignToNewOrder(browser, { width: 667, height: 331 });
    await page.getByRole("radio", { name: "Existing Order" }).click();
    await page.getByText("Select Order").waitFor();
    await reachEnd(page, "Assign");
  });

  test("Getting started", async (browser) => {
    const page = await open(browser, "dashboard", { width: 667, height: 331 });
    await button(page, /sidebar/i).click();
    await button(page, "Getting started").click();
    await page.getByRole("heading", { name: /^Welcome/ }).waitFor();
    await reachEnd(page, "Continue");

    await button(page, "Continue").scrollIntoViewIfNeeded();
    await button(page, "Continue").click();
    const nextHeading = page.getByRole("heading", { name: /^Install/ });
    await nextHeading.waitFor();
    await expectInWindow(page, nextHeading);
  });

  test("Getting started fits its last step's buttons at 320 px", async (browser) => {
    const page = await open(browser, "dashboard", { width: 320, height: 568 });
    await button(page, /sidebar/i).click();
    await button(page, "Getting started").click();
    for (const heading of [/^Install/, /^Pick/]) {
      await button(page, "Continue").click();
      await page.getByRole("heading", { name: heading }).waitFor();
    }
    const dialog = await boxOf(page.getByRole("dialog"));
    const last = await boxOf(button(page, "Get started"));
    expect(dialog.right - last.right).toBeGreaterThanOrEqual(12);
  });
});

const toolbar = (main: Locator) => ({
  Filters: main.getByRole("button", { name: "Filters", exact: true }),
  Sort: main.getByRole("combobox", { name: "Sorted by Manual" }),
  Add: main.getByRole("link", { name: "Add", exact: true }),
});
type IconOnly = readonly [
  place: string,
  width: number,
  controls: (main: Locator) => Readonly<Record<string, Locator>>,
];
const ICON_ONLY: readonly IconOnly[] = [
  ["collection", 390, toolbar],
  [
    "collection",
    1024,
    (main) => ({
      ...toolbar(main),
      Columns: main.getByRole("combobox").filter({ hasText: "Columns" }),
    }),
  ],
  ["orders/order-1", 390, (main) => ({ Sort: toolbar(main).Sort })],
  [
    "expenses?shop=%5B%22AmiAmi%22%5D",
    390,
    (main) => ({ "Reset Filters": main.getByRole("button", { name: "Reset Filters" }) }),
  ],
  ["add", 390, (main) => ({ Lists: main.getByRole("button", { name: "Lists", exact: true }) })],
  ["add", 320, (main) => ({ Lists: main.getByRole("button", { name: "Wishlist and Lists" }) })],
];

const iconInsets = async (control: Locator) => {
  const { left, right } = await boxOf(control);
  const shown = await control.locator("svg:visible").all();
  const icons = await Promise.all(shown.map(boxOf));
  expect(icons.length).toBeGreaterThan(0);
  return {
    left: Math.min(...icons.map((icon) => icon.left)) - left,
    right: right - Math.max(...icons.map((icon) => icon.right)),
  };
};

test.each(ICON_ONLY)(
  "on /%s at %d px a button that shows only its icon has it in the middle",
  async (browser, place, width, controls) => {
    const page = await open(browser, place, {
      width,
      before: hold("**/api/expenses/**", Promise.withResolvers<true>().promise),
    });
    const offCenter: string[] = [];
    for (const [name, control] of Object.entries(controls(page.locator("#main-content")))) {
      const { left, right } = await iconInsets(control);
      if (Math.abs(left - right) / 2 > 0.5) offCenter.push(`${name}: ${left} left, ${right} right`);
    }
    expect(offCenter).toEqual([]);
  },
);

test("a long List title in the Add to List dialog ends in an ellipsis", async (browser) => {
  const page = await open(browser, "orders/order-1", { width: 390 });
  await button(page, "Add to List").click();
  const title = page.getByText(LONG_LIST_TITLE).first();
  await title.waitFor();
  const { display, textOverflow, isCut } = await title.evaluate((label) => ({
    display: getComputedStyle(label).display,
    textOverflow: getComputedStyle(label).textOverflow,
    isCut: label.scrollWidth > label.clientWidth,
  }));
  // CSS draws no ellipsis for text that sits straight in a flex box.
  expect({ display, textOverflow, isCut }).toEqual({
    display: "block",
    textOverflow: "ellipsis",
    isCut: true,
  });
});

test.each(TOUCH_SCREENS)(
  "the Add page's 24 results fit %d by %d",
  async (browser, width, height) => {
    const page = await open(browser, "add", { width, height });
    await button(page, "Search myakiba").click();
    const field = page.getByPlaceholder("Search by title");
    await field.fill("frieren");
    await page.getByRole("option").nth(23).waitFor({ state: "attached" });
    await page.waitForTimeout(300);
    await expectInWindow(page, page.getByRole("dialog", { name: "Add from myakiba" }));
    await expectInWindow(page, field);
    await expectInWindow(page, page.getByRole("link", { name: /Search MFC for/ }));
    const last = page.getByRole("option").last();
    await last.scrollIntoViewIfNeeded();
    await expectInWindow(page, last);
  },
);
