import type { Order, OrderedOrders, OrderItem } from "@myakiba/contracts/orders/types";
import { ORDERED_HEAD_ROWS } from "@myakiba/contracts/shared/ordered-list";
import type { OrderedList } from "@myakiba/contracts/shared/ordered-list";

/** Answers a rows read with the rows whose ids it asks for. */
export function answerRows<Row>(
  url: URL,
  rows: readonly Row[],
  idOf: (row: Row) => string,
): Response {
  const ids = new Set(url.searchParams.getAll("ids").flatMap((id) => id.split(",")));
  return Response.json(rows.filter((row) => ids.has(idOf(row))));
}

/** Answers the id read and the rows read of the Orders page from `orders`. */
export function answerOrders(url: URL, orders: readonly Order[]): Response {
  if (url.pathname === "/api/orders/rows") return answerRows(url, orders, (row) => row.orderId);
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

export const readsOrderItems = ({ pathname }: URL): boolean =>
  /\/api\/orders\/[^/]+\/items(\/ids|\/rows)?$/u.test(pathname);

/** Answers the id read, the rows read and the paged read of one Order's items from `items`. */
export function answerOrderItems(url: URL, items: readonly OrderItem[] = []): Response {
  if (url.pathname.endsWith("/rows")) return answerRows(url, items, ({ id }) => id);
  const totalCount = items.length;
  if (url.pathname.endsWith("/ids")) {
    return Response.json({
      ids: items.map(({ id }) => id),
      head: items.slice(0, ORDERED_HEAD_ROWS),
      totalCount,
    } satisfies OrderedList<OrderItem>);
  }
  const offset = Number(url.searchParams.get("offset") ?? 0);
  const limit = Number(url.searchParams.get("limit") ?? totalCount);
  return Response.json({ items: items.slice(offset, offset + limit), totalCount });
}
