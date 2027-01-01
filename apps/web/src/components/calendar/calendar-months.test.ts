import { expect, test } from "bun:test";
import type { CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import { monthsAround } from "./calendar-months";

const summary = (year: number, month: number): CalendarMonthSummary => ({
  year,
  month,
  count: month,
  images: [`/${year}-${month}.jpg`],
});
const MONTHS = [summary(2025, 12), summary(2026, 3), summary(2026, 11), summary(2028, 1)];

test("the shown year has all its months, the empty ones too", () => {
  const { year } = monthsAround(MONTHS, { year: 2026, month: 5 });

  expect(year.map(({ month }) => month)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  expect(year.filter(({ count }) => count > 0)).toEqual([summary(2026, 3), summary(2026, 11)]);
  expect(year[0]).toEqual({ year: 2026, month: 1, count: 0, images: [] });
});

test.each([
  ["inside the year", { year: 2026, month: 5 }, summary(2026, 3), summary(2026, 11)],
  ["across years", { year: 2026, month: 12 }, summary(2026, 11), summary(2028, 1)],
  ["never the shown month", { year: 2026, month: 3 }, summary(2025, 12), summary(2026, 11)],
  ["before them all", { year: 2020, month: 1 }, undefined, summary(2025, 12)],
  ["after them all", { year: 2030, month: 1 }, summary(2028, 1), undefined],
])("the nearest months with releases, %s", (_where, shown, previous, next) => {
  const around = monthsAround(MONTHS, shown);

  expect(around.previous).toEqual(previous);
  expect(around.next).toEqual(next);
});
