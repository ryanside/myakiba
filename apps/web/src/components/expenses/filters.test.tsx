import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import { ExpensesFilters, rangeDates } from "./filters";

afterEach(cleanup);

test("This year and Last year are whole calendar years on the browser's day, and All time has no bounds", () => {
  const newYearsDay = new Date(2026, 0, 1, 0, 30);
  expect(rangeDates("this-year", newYearsDay)).toEqual({
    dateStart: "2026-01-01",
    dateEnd: "2026-12-31",
  });
  expect(rangeDates("last-year", newYearsDay)).toEqual({
    dateStart: "2025-01-01",
    dateEnd: "2025-12-31",
  });
  expect(rangeDates("all-time", newYearsDay)).toEqual({});
});

const props = { isLoading: false, shopOptions: ["AmiAmi"], onChange: () => {}, onClear: () => {} };

test("Reset Filters shows only when a Shop is chosen, whatever the range", () => {
  render(<ExpensesFilters filters={{ range: "all-time" }} {...props} />);
  expect(screen.queryByRole("button", { name: "Reset Filters" })).toBeNull();
  cleanup();

  render(<ExpensesFilters filters={{ shop: ["AmiAmi"] }} {...props} />);
  expect(screen.getByRole("button", { name: "Reset Filters" })).toBeTruthy();
});
