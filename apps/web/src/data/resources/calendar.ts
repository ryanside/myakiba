import type {
  CalendarMoneyQuery,
  CalendarMonth,
  CalendarMonthsQuery,
  CalendarQuery,
} from "@myakiba/contracts/calendar/schema";
import {
  getCalendar,
  getCalendarMoney,
  getCalendarMonths,
  getWishlistReleases,
} from "@/queries/calendar";
import { getReleaseCalendar } from "@/queries/dashboard";
import { rootedRead } from "../client";

export function monthOf(date: Date): CalendarMonth {
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

export const calendar = {
  view: rootedRead("calendar", {
    key: ({ view, month, year, paid }: CalendarQuery) =>
      ["calendar", view, month, year, paid] as const,
    load: ({ view, month, year, paid }) => getCalendar({ view, month, year, paid }),
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  money: rootedRead("calendar", {
    key: ({ month, year, paid }: CalendarMoneyQuery) =>
      ["calendar", "money", month, year, paid] as const,
    load: ({ month, year, paid }) => getCalendarMoney({ month, year, paid }),
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  months: rootedRead("calendar", {
    key: ({ view, paid, wishlist }: CalendarMonthsQuery) =>
      ["calendar", "months", view, paid, wishlist] as const,
    load: getCalendarMonths,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  wishlist: rootedRead("wishlist", {
    key: ({ month, year }: CalendarMonth) => ["wishlistReleases", month, year] as const,
    load: ({ month, year }) => getWishlistReleases({ month, year }),
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  releases: rootedRead("calendar", {
    key: ({ month, year }: CalendarMonth) => ["releaseCalendar", month, year] as const,
    load: ({ month, year }) => getReleaseCalendar(month, year),
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
};
