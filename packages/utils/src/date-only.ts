import * as z from "zod";

type DateOnlyParts = Readonly<{
  year: number;
  month: number;
  day: number;
}>;

type DateOnlyRange = Readonly<{
  start: string;
  end: string;
}>;

const DATE_ONLY_SCHEMA = z.iso.date().transform((value): DateOnlyParts => {
  const [year = 0, month = 0, day = 0] = value.split("-").map(Number);
  return { year, month, day };
});
const YEAR_ONLY_PATTERN = /^\d{4}$/;
const MONTH_YEAR_PATTERN = /^(\d{1,2})\/(\d{4})$/;
const MONTH_DAY_YEAR_PATTERN = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/;

/** Reads a YYYY-MM-DD value, or the date part of an ISO time. */
export function getValidDateOnlyParts(value: string): DateOnlyParts | null {
  return DATE_ONLY_SCHEMA.safeParse(value.trim().split("T")[0]).data ?? null;
}

/** Writes the UTC day of a Date as YYYY-MM-DD. */
export function toUtcDateOnly(value: Date): string {
  const year = String(value.getUTCFullYear()).padStart(4, "0");
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const day = String(value.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** Returns inclusive YYYY-MM-DD bounds for a calendar month. */
export function getDateOnlyMonthBounds(year: number, month: number): DateOnlyRange {
  const end = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return {
    start: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-01`,
    end: `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(end).padStart(2, "0")}`,
  };
}

/** A release date as MFC printed it: the first day of the period it names, and how long that is. */
export type MfcDate = {
  readonly start: string;
  readonly precision: "day" | "month" | "year";
};

/**
 * Reads a release date as MFC prints it.
 *
 * @example
 * normalizeMfcDate("2006")
 * // { start: "2006-01-01", precision: "year" }
 *
 * @example
 * normalizeMfcDate("09/2010")
 * // { start: "2010-09-01", precision: "month" }
 *
 * @example
 * normalizeMfcDate("09/18/2025")
 * // { start: "2025-09-18", precision: "day" }
 */
export function normalizeMfcDate(dateStr: string): MfcDate | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;

  if (YEAR_ONLY_PATTERN.test(trimmed)) return mfcDate(Number(trimmed), 1, 1, "year");

  const monthYearMatch = trimmed.match(MONTH_YEAR_PATTERN);
  if (monthYearMatch) {
    return mfcDate(Number(monthYearMatch[2]), Number(monthYearMatch[1]), 1, "month");
  }

  const monthDayYearMatch = trimmed.match(MONTH_DAY_YEAR_PATTERN);
  if (monthDayYearMatch) {
    const [, month, day, year] = monthDayYearMatch.map(Number);
    return mfcDate(year ?? 0, month ?? 0, day ?? 0, "day");
  }

  const datePart = trimmed.split("T")[0] ?? trimmed;
  const result = DATE_ONLY_SCHEMA.safeParse(datePart);
  return result.success
    ? mfcDate(result.data.year, result.data.month, result.data.day, "day")
    : null;
}

/** Postgres has no year 0, and MFC prints no release year before 1000. */
const EARLIEST_MFC_YEAR = 1000;

function mfcDate(
  year: number,
  month: number,
  day: number,
  precision: MfcDate["precision"],
): MfcDate | null {
  if (year < EARLIEST_MFC_YEAR) return null;
  const isoDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return DATE_ONLY_SCHEMA.safeParse(isoDate).success ? { start: isoDate, precision } : null;
}

/**
 * Parses a date-only value into a local-midnight Date for date-picker components.
 */
export function parseLocalDateOnly(value: string): Date | undefined {
  const parts = getValidDateOnlyParts(value);
  if (!parts) return undefined;

  // The Date constructor reads a year below 100 as 19xx, and setFullYear does not.
  const date = new Date(2000, 0, 1);
  date.setFullYear(parts.year, parts.month - 1, parts.day);
  return date;
}
