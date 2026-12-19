import { afterEach, describe, expect, test } from "bun:test";
import { DATE_FORMATS } from "@myakiba/contracts/shared/constants";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import {
  formatDateOnlyForDisplay,
  formatReleaseDate,
  releaseCalendarOrder,
  releaseGroupCaption,
  releasePeriodEnd,
} from "./date-display";

const DAY: ReleaseDate = { start: "2026-06-18", precision: "day" };
const MONTH: ReleaseDate = { start: "2026-06-01", precision: "month" };
const YEAR: ReleaseDate = { start: "2026-01-01", precision: "year" };

describe("formatReleaseDate shows only what is known of a release date", () => {
  test.each([
    ["MM/DD/YYYY", "06/18/2026"],
    ["DD/MM/YYYY", "18/06/2026"],
    ["YYYY/MM/DD", "2026/06/18"],
    ["YYYY/DD/MM", "2026/18/06"],
  ] as const)("a day reads in the %s setting as %s", (format, shown) => {
    expect(formatReleaseDate(DAY, format)).toBe(shown);
  });

  test.each(DATE_FORMATS)("a month reads Jun 2026 and a year 2026 in the %s setting", (format) => {
    expect(formatReleaseDate(MONTH, format)).toBe("Jun 2026");
    expect(formatReleaseDate(YEAR, format)).toBe("2026");
  });

  test("the long and weekday forms name a day only when it is known", () => {
    expect(formatReleaseDate(DAY, "long")).toBe("June 18th, 2026");
    expect(formatReleaseDate(DAY, "weekday")).toBe("Thu, Jun 18");
    expect(formatReleaseDate(MONTH, "long")).toBe("Jun 2026");
    expect(formatReleaseDate(MONTH, "weekday")).toBe("Jun 2026");
    expect(formatReleaseDate(YEAR, "weekday")).toBe("2026");
  });

  test("a year below 100 reads as that year, not as 19xx", () => {
    expect(formatReleaseDate({ start: "0050-06-18", precision: "day" })).toBe("06/18/0050");
    expect(formatReleaseDate({ start: "0050-06-01", precision: "month" })).toBe("Jun 0050");
    expect(formatReleaseDate({ start: "0050-01-01", precision: "year" })).toBe("0050");
  });

  test("no date reads n/a", () => {
    expect(formatReleaseDate(null)).toBe("n/a");
  });
});

test("the calendar puts a release known only to its month or year at the head of that period", () => {
  const juneFirst: ReleaseDate = { start: "2026-06-01", precision: "day" };
  const julyFirst: ReleaseDate = { start: "2026-07-01", precision: "day" };
  expect([julyFirst, DAY, juneFirst, MONTH].toSorted(releaseCalendarOrder)).toEqual([
    MONTH,
    juneFirst,
    DAY,
    julyFirst,
  ]);
});

test("a calendar group caption names a day or a year, and no month the page already names", () => {
  expect(releaseGroupCaption(DAY)).toBe("Thu, Jun 18");
  expect(releaseGroupCaption(MONTH)).toBeNull();
  expect(releaseGroupCaption(YEAR)).toBe("2026");
});

describe("a date-only value reads as its own day in every time zone", () => {
  const realTimeZone = process.env.TZ;
  afterEach(() => {
    if (realTimeZone === undefined) delete process.env.TZ;
    else process.env.TZ = realTimeZone;
  });

  test("Pacific/Kiritimati, which skipped 1994-12-31, still shows that day and ends December on it", () => {
    process.env.TZ = "Pacific/Kiritimati";
    const skipped: ReleaseDate = { start: "1994-12-31", precision: "day" };
    expect(formatReleaseDate(skipped)).toBe("12/31/1994");
    expect(formatReleaseDate(skipped, "long")).toBe("December 31st, 1994");
    expect(releaseGroupCaption(skipped)).toBe("Sat, Dec 31");
    expect(formatDateOnlyForDisplay("1994-12-31")).toBe("12/31/1994");
    expect(releasePeriodEnd({ start: "1994-12-01", precision: "month" })).toBe("1994-12-31");
    expect(releasePeriodEnd({ start: "1994-01-01", precision: "year" })).toBe("1994-12-31");
  });

  test("Pacific/Apia, which skipped 2011-12-30, still shows that day", () => {
    process.env.TZ = "Pacific/Apia";
    const skipped: ReleaseDate = { start: "2011-12-30", precision: "day" };
    expect(formatReleaseDate(skipped)).toBe("12/30/2011");
    expect(releaseGroupCaption(skipped)).toBe("Fri, Dec 30");
    expect(formatDateOnlyForDisplay("2011-12-30")).toBe("12/30/2011");
  });

  test.each(["UTC", "America/Los_Angeles", "America/New_York", "Europe/London", "Asia/Tokyo"])(
    "%s shows each day as itself, across its daylight-saving changes too",
    (timeZone) => {
      process.env.TZ = timeZone;
      for (const [start, shown, caption] of [
        ["2026-03-08", "03/08/2026", "Sun, Mar 8"],
        ["2026-03-29", "03/29/2026", "Sun, Mar 29"],
        ["2026-10-25", "10/25/2026", "Sun, Oct 25"],
        ["2026-11-01", "11/01/2026", "Sun, Nov 1"],
        ["2026-06-18", "06/18/2026", "Thu, Jun 18"],
      ] as const) {
        const date: ReleaseDate = { start, precision: "day" };
        expect([formatReleaseDate(date), releaseGroupCaption(date)]).toEqual([shown, caption]);
        expect(formatDateOnlyForDisplay(start)).toBe(shown);
      }
      expect(releasePeriodEnd({ start: "2026-03-01", precision: "month" })).toBe("2026-03-31");
      expect(releasePeriodEnd({ start: "2026-02-01", precision: "month" })).toBe("2026-02-28");
      expect(releasePeriodEnd({ start: "2026-01-01", precision: "year" })).toBe("2026-12-31");
    },
  );
});
