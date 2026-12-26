import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ExpensesFilters } from "./filters";
import { rangeDates, rangeOfYear } from "./range";
import type { ExpensesView } from "./range";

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

test("the Shop filter names a record with no Shop Unassigned, chosen or not", async () => {
  render(<ExpensesFilters {...props} shopOptions={["", "AmiAmi"]} filters={{ shop: [""] }} />);
  await userEvent.click(screen.getByRole("button", { name: "Unassigned" }));

  expect(
    await screen.findByRole("menuitemcheckbox", { name: "Unassigned", checked: true }),
  ).toBeTruthy();
});

test("an opened year is that whole calendar year", () => {
  expect(rangeDates(2023, new Date(2026, 11, 18))).toEqual({
    dateStart: "2023-01-01",
    dateEnd: "2023-12-31",
  });
});

test("the current and previous years open as This year and Last year, an older year as itself", () => {
  const today = new Date(2026, 11, 18);
  expect(rangeOfYear(2026, today)).toBeUndefined();
  expect(rangeOfYear(2025, today)).toBe("last-year");
  expect(rangeOfYear(2023, today)).toBe(2023);
});

const pressedRanges = () =>
  screen
    .getAllByRole("button")
    .filter((button) => button.getAttribute("aria-pressed") !== null)
    .map(
      (button) =>
        `${button.textContent}${button.getAttribute("aria-pressed") === "true" ? "*" : ""}`,
    );

test("an opened year shows as one extra selected choice between Last year and All time", () => {
  render(<ExpensesFilters filters={{ range: 2023 }} {...props} />);
  expect(pressedRanges()).toEqual(["This year", "Last year", "2023*", "All time"]);
  cleanup();

  render(<ExpensesFilters filters={{ range: "all-time" }} {...props} />);
  expect(pressedRanges()).toEqual(["This year", "Last year", "All time*"]);
});

test("choosing a preset leaves the opened year and keeps the Shop", async () => {
  const changes: ExpensesView[] = [];
  render(
    <ExpensesFilters
      {...props}
      filters={{ range: 2023, shop: ["AmiAmi"] }}
      onChange={(next) => changes.push(next)}
    />,
  );
  await userEvent.click(screen.getByRole("button", { name: "All time" }));
  await userEvent.click(screen.getByRole("button", { name: "This year" }));
  await userEvent.click(screen.getByRole("button", { name: "2023" }));

  expect(changes).toEqual([
    { range: "all-time", shop: ["AmiAmi"] },
    { range: undefined, shop: ["AmiAmi"] },
  ]);
});
