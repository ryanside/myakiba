import { expect, test } from "bun:test";
import { rangeDates } from "./filters";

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
