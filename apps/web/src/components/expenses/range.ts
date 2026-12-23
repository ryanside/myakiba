import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import { endOfYear, format, startOfYear, subYears } from "date-fns";

export const EXPENSE_RANGES = ["this-year", "last-year", "all-time"] as const;
export type ExpenseRange = (typeof EXPENSE_RANGES)[number];

export function rangeDates(
  range: ExpenseRange | number,
  today: Date = new Date(),
): Pick<ExpenseFilters, "dateStart" | "dateEnd"> {
  if (range === "all-time") return {};
  const year = yearOf(range, today);
  return {
    dateStart: format(startOfYear(year), "yyyy-MM-dd"),
    dateEnd: format(endOfYear(year), "yyyy-MM-dd"),
  };
}

function yearOf(range: Exclude<ExpenseRange, "all-time"> | number, today: Date): Date {
  if (range === "this-year") return today;
  if (range === "last-year") return subYears(today, 1);
  return new Date(range, 0, 1);
}

export interface ExpensesView {
  readonly range?: Exclude<ExpenseRange, "this-year"> | number;
  readonly shop?: string[];
}

export function rangeOfYear(year: number, today: Date = new Date()): ExpensesView["range"] {
  if (year === today.getFullYear()) return undefined;
  if (year === today.getFullYear() - 1) return "last-year";
  return year;
}
