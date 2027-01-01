import { expect, test } from "bun:test";
import { isPresetRange, presetRange } from "./date-presets";

test.each([
  ["Last 30 days", "2026-03-15", "2026-02-14", "2026-03-15"],
  ["This month", "2028-02-10", "2028-02-01", "2028-02-29"],
  ["Next month", "2026-12-31", "2027-01-01", "2027-01-31"],
  ["Last month", "2026-01-31", "2025-12-01", "2025-12-31"],
  ["Last month", "2026-03-31", "2026-02-01", "2026-02-28"],
  ["This year", "2026-03-15", "2026-01-01", "2026-12-31"],
  ["Next year", "2026-12-31", "2027-01-01", "2027-12-31"],
  ["Last year", "2026-01-01", "2025-01-01", "2025-12-31"],
] as const)("%s on %s runs from %s to %s", (preset, today, start, end) => {
  expect(presetRange(preset, today)).toEqual({ start, end });
});

test("only the exact range is the named one", () => {
  const isLastMonth = (start?: string, end?: string) =>
    isPresetRange("Last month", { start, end }, "2026-03-15");

  expect(isLastMonth("2026-02-01", "2026-02-28")).toBe(true);
  expect(isLastMonth("2026-02-01", "2026-02-27")).toBe(false);
  expect(isLastMonth("2026-02-01")).toBe(false);
  expect(isLastMonth()).toBe(false);
});
