import type { Result } from "better-result";
import { call } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { app } from "@/lib/treaty-client";
import type {
  CalendarMoneyQuery,
  CalendarMonth,
  CalendarQuery,
} from "@myakiba/contracts/calendar/schema";

export type CalendarResponse = NonNullable<
  Awaited<ReturnType<typeof app.api.calendar.get>>["data"]
>;

export type CalendarItemsResponse = Extract<CalendarResponse, { view: "items" }>;
export type CalendarOrdersResponse = Extract<CalendarResponse, { view: "orders" }>;

export type CalendarItem = CalendarItemsResponse["items"][number];
export type CalendarOrder = CalendarOrdersResponse["orders"][number];

export function getCalendar(query: CalendarQuery): Promise<Result<CalendarResponse, ApiFailure>> {
  return call(app.api.calendar.get({ query }), {
    fallback: "Failed to get calendar",
    empty: "Failed to get calendar",
  });
}

export type CalendarMoney = NonNullable<
  Awaited<ReturnType<typeof app.api.calendar.money.get>>["data"]
>;

export function getCalendarMoney(
  query: CalendarMoneyQuery,
): Promise<Result<CalendarMoney, ApiFailure>> {
  return call(app.api.calendar.money.get({ query }), {
    fallback: "Failed to get the month's costs",
    empty: "Failed to get the month's costs",
  });
}

export type WishlistRelease = NonNullable<
  Awaited<ReturnType<typeof app.api.calendar.wishlist.get>>["data"]
>[number];

export function getWishlistReleases(
  query: CalendarMonth,
): Promise<Result<readonly WishlistRelease[], ApiFailure>> {
  return call(app.api.calendar.wishlist.get({ query }), {
    fallback: "Failed to get Wishlist releases",
    empty: "Failed to get Wishlist releases",
  });
}
