import { afterEach, expect, spyOn, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import { ExpensesFilters } from "@/components/expenses/filters";
import { Screen } from "@/components/showcase/screens/expenses";
import { MONTHS_IN, SPEND_IN } from "@/components/showcase/screens/expenses-parts";
import { ExpensesPresetsDemo } from ".";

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

test("the demo and the Expenses screen show the page's presets, monthly bars on This year and yearly bars on All time, and ask the server nothing", () => {
  const fetchSpy = spyOn(globalThis, "fetch");
  const presets = pagePresets();
  expect(presets).toEqual(["This year", "Last year", "All time"]);

  const demo = render(<ExpensesPresetsDemo theme="dark" />);
  expect(shownPresets(demo.container)).toEqual(presets);
  expect(demo.container.querySelectorAll("[data-bar]").length).toBe(12);
  cleanup();

  const page = render(<Screen now={new Date(2031, 5, 15)} />);
  expect(shownPresets(page.container)).toEqual(presets);
  expect(page.container.querySelectorAll("[data-bar]").length).toBe(3);
  for (const year of ["2029", "2030", "2031"]) {
    expect(page.container.textContent).toContain(year);
  }

  expect(fetchSpy).not.toHaveBeenCalled();
  fetchSpy.mockRestore();
});

test("each range's Spend headline is at least the Collection Spend its bars add up to", () => {
  for (const range of ["this-year", "last-year", "all-time"] as const) {
    const collectionSpend = MONTHS_IN[range].reduce((sum, month) => sum + month.spend, 0);
    expect(SPEND_IN[range]).toBeGreaterThanOrEqual(collectionSpend);
  }
});
