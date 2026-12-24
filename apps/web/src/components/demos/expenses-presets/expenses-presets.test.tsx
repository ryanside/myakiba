import { afterAll, afterEach, beforeAll, expect, spyOn, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ExpensesFilters } from "@/components/expenses/filters";
import { usd } from "@/components/showcase/screens/expenses-panel";
import { COLLECTION_MONTHS, SPEND } from "@/components/showcase/screens/expenses-parts";
import { CATEGORIES, ITEM_COUNT, SHOPS } from "@/components/showcase/screens/expenses-shops";
import { isAnchor } from "@/components/stageshow/kit/measure";
import { ExpensesPresetsDemo, script } from ".";

// happy-dom has no font loading; the stage waits for fonts before it measures.
Object.defineProperty(document, "fonts", {
  configurable: true,
  value: { status: "loaded", ready: Promise.resolve() },
});

// The stage picks its layout by its width, and happy-dom gives every element none. The homepage keeps
// this demo wide enough for its whole layout.
const measured = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
beforeAll(() => {
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 960,
  });
});
afterAll(() => {
  if (measured) Object.defineProperty(HTMLElement.prototype, "clientWidth", measured);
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

const COLLECTION_SPEND = COLLECTION_MONTHS.reduce((sum, spend) => sum + spend, 0);

test("the demo shows the page's presets and a bar for each month, and asks the server nothing", () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  const presets = pagePresets();
  expect(presets).toEqual(["This year", "Last year", "All time"]);

  const { container } = render(<ExpensesPresetsDemo theme="dark" />);
  expect([...container.querySelectorAll("[data-range]")].map((range) => range.textContent)).toEqual(
    presets,
  );
  expect(container.querySelectorAll("[data-bar]").length).toBe(12);
  expect(container.textContent).toContain(usd(SPEND));

  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

test("its cursor opens Orders, then goes back to Collection", async () => {
  for (const layout of ["wide", "compact"] as const) {
    const opened: unknown[] = [];
    let pointedAt: string | undefined;
    const act: Parameters<typeof script>[0] = {
      layout,
      signal: new AbortController().signal,
      wait: async () => {},
      moveCursor: async (to) => {
        pointedAt = isAnchor(to) ? to.at : undefined;
      },
      click: async () => {
        opened.push(pointedAt);
      },
      set: async () => {},
      put: (patch) => {
        if ("scope" in patch) opened.push(patch.scope);
      },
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
    expect(opened).toEqual(["tab-Orders", "Orders", "tab-Collection", "Collection"]);
  }
});

test("under reduced motion the demo holds still on Orders, where Unpaid Costs stands", () => {
  localStorage.setItem("appearance:reduceMotion", "true");
  try {
    const { container } = render(<ExpensesPresetsDemo theme="dark" />);
    expect(container.textContent).toContain("Unpaid Costs");
  } finally {
    localStorage.removeItem("appearance:reduceMotion");
  }
});

test("the shops and categories agree with the bars, and Spend covers them", () => {
  expect(CATEGORIES.reduce((sum, row) => sum + row.spend, 0)).toBe(COLLECTION_SPEND);
  expect(CATEGORIES.reduce((sum, row) => sum + row.count, 0)).toBe(ITEM_COUNT);

  for (const row of SHOPS) {
    expect(row.share).toBe(Math.round((row.spend / COLLECTION_SPEND) * 1000) / 10);
    expect(row.average).toBe(Math.round(row.spend / row.items));
  }
  expect(SHOPS.reduce((sum, row) => sum + row.spend, 0)).toBeLessThanOrEqual(COLLECTION_SPEND);
  expect(SHOPS.reduce((sum, row) => sum + row.items, 0)).toBeLessThanOrEqual(ITEM_COUNT);
  expect(SPEND).toBeGreaterThanOrEqual(COLLECTION_SPEND);
});
