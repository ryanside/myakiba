import type { Order, OrderedOrders } from "@myakiba/contracts/orders/types";
import { ORDERED_HEAD_ROWS } from "@myakiba/contracts/shared/ordered-list";

/** Answers the id read and the rows read of the Orders page from `orders`. */
export function answerOrders(url: URL, orders: readonly Order[]): Response {
  if (url.pathname === "/api/orders/rows") {
    const ids = new Set(url.searchParams.getAll("ids").flatMap((id) => id.split(",")));
    return Response.json(orders.filter(({ orderId }) => ids.has(orderId)));
  }
  const search = url.searchParams.get("search") ?? "";
  const matches = orders.filter(({ title }) => title.includes(search));
  return Response.json({
    ids: matches.map(({ orderId }) => orderId),
    head: matches.slice(0, ORDERED_HEAD_ROWS),
    totalCount: matches.length,
    totalSpent: 1000,
    activeOrders: 1,
    unpaidCosts: 0,
  } satisfies OrderedOrders);
}
