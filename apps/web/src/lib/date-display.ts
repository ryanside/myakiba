import { format as formatDateFns, lastDayOfMonth, lastDayOfYear, parseISO } from "date-fns";
import { UTCDate } from "@date-fns/utc";
import { getValidDateOnlyParts } from "@myakiba/utils/date-only";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import { RELEASE_DATE_PRECISIONS } from "@myakiba/contracts/shared/constants";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";

export const YEARS_AHEAD = 10;

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const DATE_PATTERN_BY_FORMAT = {
  "MM/DD/YYYY": "MM/dd/yyyy",
  "DD/MM/YYYY": "dd/MM/yyyy",
  "YYYY/MM/DD": "yyyy/MM/dd",
  "YYYY/DD/MM": "yyyy/dd/MM",
} satisfies Readonly<Record<DateFormat, string>>;

const TIMESTAMP_PATTERN_BY_FORMAT = {
  "MM/DD/YYYY": "MM/dd/yyyy, h:mm a",
  "DD/MM/YYYY": "dd/MM/yyyy, h:mm a",
  "YYYY/MM/DD": "yyyy/MM/dd, HH:mm",
  "YYYY/DD/MM": "yyyy/dd/MM, HH:mm",
} satisfies Readonly<Record<DateFormat, string>>;

const RELATIVE_TIME_FORMATTER = new Intl.RelativeTimeFormat("en-US", {
  numeric: "auto",
  style: "narrow",
});

function parseDateOnlyInUtc(value: string): UTCDate | undefined {
  const parts = getValidDateOnlyParts(value);
  if (!parts) return undefined;

  const date = new UTCDate(0);
  date.setFullYear(parts.year, parts.month - 1, parts.day);
  return date;
}

export function formatDateOnlyForDisplay(
  value: string | Date,
  format: DateFormat = "MM/DD/YYYY",
): string {
  const date = value instanceof Date ? value : parseDateOnlyInUtc(value);
  if (!date) return "Invalid date";

  return formatDateFns(date, DATE_PATTERN_BY_FORMAT[format]);
}

const RELEASE_PATTERN_BY_PRECISION = {
  month: "MMM yyyy",
  year: "yyyy",
} satisfies Readonly<Record<Exclude<ReleaseDate["precision"], "day">, string>>;

const WEEKDAY_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "UTC",
  weekday: "short",
  month: "short",
  day: "numeric",
});

type ReleaseDayStyle = DateFormat | "medium" | "long" | "weekday";

export function formatReleaseDate(
  value: ReleaseDate | null | undefined,
  dayStyle: ReleaseDayStyle = "MM/DD/YYYY",
): string {
  if (!value) return "n/a";
  const date = parseDateOnlyInUtc(value.start);
  if (!date) return "Invalid date";
  if (value.precision !== "day") {
    return formatDateFns(date, RELEASE_PATTERN_BY_PRECISION[value.precision]);
  }
  switch (dayStyle) {
    case "medium":
      return formatDateFns(date, "PP");
    case "long":
      return formatDateFns(date, "PPP");
    case "weekday":
      return WEEKDAY_FORMATTER.format(date);
    default:
      return formatDateFns(date, DATE_PATTERN_BY_FORMAT[dayStyle]);
  }
}

export function releasePeriodEnd({ start, precision }: ReleaseDate): string {
  const date = parseDateOnlyInUtc(start);
  if (!date || precision === "day") return start;
  const end = precision === "month" ? lastDayOfMonth(date) : lastDayOfYear(date);
  return formatDateFns(end, "yyyy-MM-dd");
}

export function releaseGroupCaption(date: ReleaseDate): string {
  if (date.precision === "day") return formatReleaseDate(date, "weekday");
  const month = MONTH_NAMES[Number(date.start.slice(5, 7)) - 1];
  return `Sometime in ${date.precision === "month" ? month : formatReleaseDate(date)}`;
}

const breadth = (date: ReleaseDate) => RELEASE_DATE_PRECISIONS.indexOf(date.precision);
const monthStart = (date: ReleaseDate) => date.start.slice(0, 7);

export function releaseCalendarOrder(a: ReleaseDate, b: ReleaseDate): number {
  return (
    monthStart(a).localeCompare(monthStart(b)) ||
    breadth(a) - breadth(b) ||
    a.start.localeCompare(b.start)
  );
}

export function formatTimestampForDisplay(value: string, format: DateFormat): string {
  return formatDateFns(parseISO(value), TIMESTAMP_PATTERN_BY_FORMAT[format]);
}

export function formatRelativeTimeToNow(date: Date): string {
  const diffSeconds = Math.round((date.getTime() - Date.now()) / 1000);
  const absSeconds = Math.abs(diffSeconds);
  if (absSeconds < 60) return "just now";

  if (absSeconds < 60 * 60) {
    return RELATIVE_TIME_FORMATTER.format(Math.round(diffSeconds / 60), "minute");
  }

  if (absSeconds < 60 * 60 * 24) {
    return RELATIVE_TIME_FORMATTER.format(Math.round(diffSeconds / (60 * 60)), "hour");
  }

  return RELATIVE_TIME_FORMATTER.format(Math.round(diffSeconds / (60 * 60 * 24)), "day");
}
