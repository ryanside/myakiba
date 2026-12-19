import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ExpensesFilters } from "@/components/expenses/filters";
import { Screen } from "@/components/showcase/screens/expenses";
import { usd } from "@/components/showcase/screens/expenses-panel";
import { MONTHS_IN, SPEND_IN } from "@/components/showcase/screens/expenses-parts";
import { CATEGORIES, ITEM_COUNT, SHOPS } from "@/components/showcase/screens/expenses-shops";
import { isAnchor } from "@/components/stageshow/kit/measure";
import { ExpensesPresetsDemo, script } from ".";

// happy-dom has no font loading; the stage waits for fonts before it measures.
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { status: "loaded", ready: Promise.resolve() },
});

afterEach(cleanup);

function pagePresets(): string[] {
  render(
    <ExpensesFilters
      filters={{}}
      isLoading={false}
      shopOptions={[]}
      onChange={() => {}}
      onClear={() => {}}
    />,
  );
  const presets = within(screen.getByRole("group", { name: "Date range" }))
    .getAllByRole("button")
    .map((button) => button.textContent ?? "");
  cleanup();
  return presets;
}

function shownPresets(container: HTMLElement): string[] {
  return [...container.querySelectorAll("[data-target]")].map((preset) => preset.textContent ?? "");
}

function monthLabels(container: HTMLElement): string[] {
  const chart = container.querySelector("[data-bar]")?.closest(".grid");
  return [...(chart?.lastElementChild?.children ?? [])].map((label) => label.textContent ?? "");
}

const THIS_YEAR_SPEND = MONTHS_IN["this-year"].reduce((sum, month) => sum + month.spend, 0);

test("the demo and the Expenses screen show the page's presets and its monthly bars, and ask the server nothing", () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  const presets = pagePresets();
  expect(presets).toEqual(["This year", "Last year", "All time"]);

  const demo = render(<ExpensesPresetsDemo theme="dark" />);
  expect(shownPresets(demo.container)).toEqual(presets);
  expect(demo.container.querySelectorAll("[data-bar]").length).toBe(12);
  cleanup();

  const page = render(<Screen now={new Date(2031, 5, 15)} />);
  expect(shownPresets(page.container)).toEqual(presets);
  expect(page.container.querySelectorAll("[data-bar]").length).toBe(12);
  expect(monthLabels(page.container)).toEqual([
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ]);

  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

test("the demo rests on This year and its cursor clicks Last year, then This year, never All time", async () => {
  const demo = render(<ExpensesPresetsDemo theme="dark" />);
  expect(demo.container.textContent).toContain(usd(SPEND_IN["this-year"]));
  const labelOf = new Map(
    [...demo.container.querySelectorAll<HTMLElement>("[data-target]")].map((preset) => [
      preset.dataset.target,
      preset.textContent ?? "",
    ]),
  );

  const clicked: (string | undefined)[] = [];
  const selected: (string | undefined)[] = [];
  const act: Parameters<typeof script>[0] = {
    layout: "wide",
    signal: new AbortController().signal,
    wait: async () => {},
    moveCursor: async () => {},
    click: async (to) => {
      clicked.push(to && isAnchor(to) ? labelOf.get(to.at) : undefined);
    },
    set: async (patch) => {
      selected.push("range" in patch ? labelOf.get(patch.range) : undefined);
    },
    put: () => {},
    rect: () => ({ x: 0, y: 0, width: 0, height: 0 }),
    snap: async () => {},
    key: async () => {},
    stagger: async () => {},
    mark: () => {},
    type: async () => {},
    drag: async () => {},
    place: () => {},
  };
  await script(act);

  expect(clicked).toEqual(["Last year", "This year"]);
  expect(selected).toEqual(clicked);
});

test("each range's Spend headline is at least the Collection Spend its bars add up to", () => {
  for (const range of ["this-year", "last-year"] as const) {
    const collectionSpend = MONTHS_IN[range].reduce((sum, month) => sum + month.spend, 0);
    expect(SPEND_IN[range]).toBeGreaterThanOrEqual(collectionSpend);
  }
});

test("the Expenses screen's strip, shops and categories agree with its This year bars", () => {
  const page = render(<Screen now={new Date(2031, 5, 15)} />);
  const text = page.container.textContent ?? "";
  expect(text).toContain(usd(SPEND_IN["this-year"]));
  expect(text).toContain(usd(THIS_YEAR_SPEND));
  expect(text).toContain(usd(Math.round(THIS_YEAR_SPEND / ITEM_COUNT)));

  expect(CATEGORIES.reduce((sum, row) => sum + row.spend, 0)).toBe(THIS_YEAR_SPEND);
  expect(CATEGORIES.reduce((sum, row) => sum + row.count, 0)).toBe(ITEM_COUNT);

  for (const row of SHOPS) {
    expect(row.share).toBe(Math.round((row.spend / THIS_YEAR_SPEND) * 1000) / 10);
    expect(row.average).toBe(Math.round(row.spend / row.items));
  }
  expect(SHOPS.reduce((sum, row) => sum + row.spend, 0)).toBeLessThanOrEqual(THIS_YEAR_SPEND);
  expect(SHOPS.reduce((sum, row) => sum + row.items, 0)).toBeLessThanOrEqual(ITEM_COUNT);
});
