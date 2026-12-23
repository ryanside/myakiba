import type { Order, OrderedOrders } from "@myakiba/contracts/orders/types";
import { ORDERED_HEAD_ROWS } from "@myakiba/contracts/shared/ordered-list";

export const order: Order = {
  orderId: "od-deleted",
  title: "Deleted order",
  shop: "AmiAmi",
  releaseDate: null,
  shippingMethod: "n/a",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: "Ordered",
  paid: false,
  shippingFee: 100,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  total: 1000,
  itemCount: 1,
  images: [],
  createdAt: "2026-11-05T00:00:00.000Z",
  updatedAt: "2026-11-05T00:00:00.000Z",
};

const ordersPage: OrderedOrders = {
  ids: [order.orderId],
  head: [order],
  totalCount: 1,
  totalSpent: 1000,
  activeOrders: 1,
  unpaidCosts: 0,
};

/** Answers the id read and the rows read of the Orders page from `orders`. */
export function answerOrders(url: URL, orders: readonly Order[]): Response {
  if (url.pathname === "/api/orders/rows") {
    const ids = new Set(url.searchParams.getAll("ids").flatMap((id) => id.split(",")));
    return Response.json(orders.filter(({ orderId }) => ids.has(orderId)));
  }
  const search = url.searchParams.get("search") ?? "";
  const matches = orders.filter(({ title }) => title.includes(search));
  return Response.json({
    ...ordersPage,
    ids: matches.map(({ orderId }) => orderId),
    head: matches.slice(0, ORDERED_HEAD_ROWS),
    totalCount: matches.length,
  } satisfies OrderedOrders);
}
