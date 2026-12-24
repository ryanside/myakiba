import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import type {
  CalendarItem,
  CalendarOrder,
  CalendarResponse,
  WishlistRelease,
} from "@/queries/calendar";

export type CalendarRelease =
  | {
      readonly kind: "item";
      readonly key: string;
      readonly date: ReleaseDate;
      readonly item: CalendarItem;
      readonly wishlisted: boolean;
    }
  | {
      readonly kind: "order";
      readonly key: string;
      readonly date: ReleaseDate;
      readonly wishlisted: false;
      readonly order: CalendarOrder;
    };

export const NO_WISHLIST_RELEASES: readonly WishlistRelease[] = [];

function itemRelease(item: CalendarItem, wishlisted: boolean): CalendarRelease {
  return { kind: "item", key: item.releaseId, date: item.releaseDate, item, wishlisted };
}

function orderRelease(order: CalendarOrder): CalendarRelease {
  return { kind: "order", key: order.orderId, date: order.releaseDate, order, wishlisted: false };
}

export function calendarReleases(
  data: CalendarResponse,
  wishlist: readonly WishlistRelease[],
): readonly CalendarRelease[] {
  if (data.view === "orders") {
    return [...data.orders.map(orderRelease), ...wishlist.map((item) => itemRelease(item, true))];
  }
  const shown = new Set(data.items.map((item) => item.releaseId));
  const wishlisted = new Set(wishlist.map((item) => item.releaseId));
  return [
    ...data.items.map((item) => itemRelease(item, wishlisted.has(item.releaseId))),
    ...wishlist.filter((item) => !shown.has(item.releaseId)).map((item) => itemRelease(item, true)),
  ];
}
