import type {
  CalendarMoneyQuery,
  CalendarMonth,
  CalendarQuery,
} from "@myakiba/contracts/calendar/schema";
import { getCalendar, getCalendarMoney, getWishlistReleases } from "@/queries/calendar";
import { getReleaseCalendar } from "@/queries/dashboard";
import { asksAgain, rootedRead } from "../client";

export function monthOf(date: Date): CalendarMonth {
  return { month: date.getMonth() + 1, year: date.getFullYear() };
}

export const calendar = {
  view: rootedRead("calendar", {
    key: ({ view, month, year, paid }: CalendarQuery) =>
      ["calendar", view, month, year, paid] as const,
    load: ({ view, month, year, paid }) => getCalendar({ view, month, year, paid }),
    staleTime: 1000 * 60 * 5,
    ...asksAgain,
  }),
  money: rootedRead("calendar", {
    key: ({ month, year, paid }: CalendarMoneyQuery) =>
      ["calendar", "money", month, year, paid] as const,
    load: ({ month, year, paid }) => getCalendarMoney({ month, year, paid }),
    staleTime: 1000 * 60 * 5,
    ...asksAgain,
  }),
  wishlist: rootedRead("wishlist", {
    key: ({ month, year }: CalendarMonth) => ["wishlistReleases", month, year] as const,
    load: ({ month, year }) => getWishlistReleases({ month, year }),
    staleTime: 1000 * 60 * 5,
    ...asksAgain,
  }),
  releases: rootedRead("calendar", {
    key: ({ month, year }: CalendarMonth) => ["releaseCalendar", month, year] as const,
    load: ({ month, year }) => getReleaseCalendar(month, year),
    staleTime: 1000 * 60 * 5,
    ...asksAgain,
  }),
};
