import type { CalendarMonth, CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import { MONTH_NAMES } from "@/lib/date-display";

export const monthIndex = ({ year, month }: CalendarMonth) => year * 12 + month;

/** What the Calendar shows around a month: its whole year, and the nearest months with releases. */
export function monthsAround(months: readonly CalendarMonthSummary[], shown: CalendarMonth) {
  const inYear = new Map(
    months.filter(({ year }) => year === shown.year).map((summary) => [summary.month, summary]),
  );
  return {
    year: MONTH_NAMES.map(
      (_, index): CalendarMonthSummary =>
        inYear.get(index + 1) ?? { year: shown.year, month: index + 1, count: 0, images: [] },
    ),
    previous: months.findLast((summary) => monthIndex(summary) < monthIndex(shown)),
    next: months.find((summary) => monthIndex(summary) > monthIndex(shown)),
  };
}
