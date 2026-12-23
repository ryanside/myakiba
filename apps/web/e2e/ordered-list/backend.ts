import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { Order } from "@myakiba/contracts/orders/types";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";

const ORDER_COUNT = 2000;
const ITEM_COUNT = 2000;
/** An Order of 1,000 items, one of 3, and 2 in every other. */
const itemCountOf = (order: number): number => ({ 1: 1000, 2: 3 })[order] ?? 2;
/** Pictures of very different heights. The check's server answers each one late. */
const pictureOf = (index: number): string => `/pictures/${index}.svg`;

/** A check's own server has no window. */
const { orderCount, titleEnd = "" } = "window" in globalThis ? window : {};
const orders: Order[] = Array.from({ length: orderCount ?? ORDER_COUNT }, (_, index) => ({
  orderId: `order-${index}`,
  title: `Order ${String(index).padStart(4, "0")}${titleEnd}`,
  shop: ["AmiAmi", "Solaris", "HobbyLink Japan"][index % 3] ?? "",
  releaseDate: { start: "2026-06-01", precision: "month" },
  shippingMethod: "EMS",
  orderDate: "2026-01-05",
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: (["Ordered", "Shipped", "Owned"] as const)[index % 3] ?? "Ordered",
  paid: index % 2 === 0,
  total: 10_000 + index,
  shippingFee: 1000,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: itemCountOf(index),
  images: Array.from({ length: index % 4 }, (__, picture) => pictureOf(index * 4 + picture)),
  createdAt: "2026-01-05T00:00:00.000Z",
  updatedAt: "2026-01-05T00:00:00.000Z",
}));

const itemAt = (
  index: number,
  {
    id,
    orderId,
    title,
  }: { readonly id: string; readonly orderId: string | null; readonly title: string },
): CollectionItem => ({
  id,
  orderId,
  orderTitle: orderId,
  itemId: `item-${index}`,
  itemExternalId: 100 + index,
  itemTitle: title,
  itemImage: index % 4 === 0 ? null : pictureOf(index),
  itemCategory: "Prepainted",
  itemScale: "1/7",
  releaseId: null,
  releaseDate: null,
  releasePrice: null,
  releaseType: null,
  releaseCurrency: null,
  releaseBarcode: null,
  status: orderId === null ? "Owned" : "Ordered",
  price: 4500 + index,
  count: 1,
  shop: "AmiAmi",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  condition: "New",
  score: "0",
  tags: [],
  notes: "",
  createdAt: "2026-01-05T00:00:00.000Z",
  updatedAt: "2026-01-05T00:00:00.000Z",
});
const collection = Array.from({ length: ITEM_COUNT }, (_, index) =>
  itemAt(index, {
    id: `co-${index}`,
    orderId: null,
    title: `Item ${String(index).padStart(4, "0")}${titleEnd}`,
  }),
);
const orderItems = new Map(
  orders.map(({ orderId, itemCount }) => [
    orderId,
    Array.from({ length: itemCount }, (_, index) =>
      itemAt(index, {
        id: `${orderId}-item-${index}`,
        orderId,
        title: `Item ${index} of ${orderId}${titleEnd}`,
      }),
    ),
  ]),
);

/** Every request the page made, as its method and path with its query. */
export const requests: string[] = [];

declare global {
  interface Window {
    requests: string[];
    /** How long each answer takes, in milliseconds. */
    latency: number;
    /** How many Orders there are, when a check sets it before the page loads. */
    orderCount?: number;
    /** What every title ends with, when a check sets it before the page loads. */
    titleEnd?: string;
    /** Forgets every answer, as a page left for long does. */
    forgetAnswers: () => void;
  }
}

const NO_TOTALS = {
  totalSpent: 0,
  activeOrders: 0,
  unpaidCosts: 0,
  totalValue: 0,
  paidItemCount: 0,
  totalItemsThisMonth: 0,
};

type Listed = { readonly id: string; readonly title: string; readonly price: number };
const asListed = ({ id, itemTitle, price }: CollectionItem): Listed => ({
  id,
  title: itemTitle,
  price,
});
const orderAsListed = ({ orderId, title, total }: Order): Listed => ({
  id: orderId,
  title,
  price: total,
});

const numberOf = (id: string): number => Number(id.slice(id.lastIndexOf("-") + 1));

/** Puts the moved rows before or after another. The rows start newest first and stay as arranged. */
function arrange<Row>(
  rows: Row[],
  idOf: (row: Row) => string,
  { movedIds, anchorId, placement }: PositionOrderInput,
): void {
  const moving = new Set(movedIds);
  const moved = rows.filter((row) => moving.has(idOf(row)));
  const rest = rows.filter((row) => !moving.has(idOf(row)));
  const end = placement === "before" ? 0 : rest.length;
  const anchor = rest.findIndex((row) => idOf(row) === anchorId);
  const place = anchorId === null ? end : anchor + (placement === "after" ? 1 : 0);
  rest.splice(place, 0, ...moved);
  rows.splice(0, rows.length, ...rest);
}

/** Answers a list's id read, its rows read or a page of it. */
function answerList<Row extends object>(
  url: URL,
  rows: readonly Row[],
  listed: (row: Row) => Listed,
): Response {
  const search = url.searchParams;
  if (url.pathname.endsWith("/rows")) {
    const byId = new Map(rows.map((row) => [listed(row).id, row]));
    const ids = search.getAll("ids").flatMap((id) => id.split(","));
    return Response.json(ids.flatMap((id) => byId.get(id) ?? []));
  }
  const matches = rows.filter((row) => listed(row).title.includes(search.get("search") ?? ""));
  const direction = search.get("order") === "asc" ? 1 : -1;
  const sort = search.get("sort");
  if (sort === "title")
    matches.sort((a, b) => direction * listed(a).title.localeCompare(listed(b).title));
  if (sort === "createdAt") matches.sort((a, b) => numberOf(listed(a).id) - numberOf(listed(b).id));
  if (sort === "price") matches.sort((a, b) => direction * (listed(a).price - listed(b).price));
  const totalCount = matches.length;
  if (!url.pathname.endsWith("/ids")) return Response.json({ items: matches, totalCount });
  return Response.json({
    ids: matches.map((row) => listed(row).id),
    head: matches.slice(0, 50),
    totalCount,
    ...NO_TOTALS,
  });
}

type Change = Partial<CollectionItem> & { readonly order?: Partial<Order> };

const orderIdOf = ({ orderId }: Order) => orderId;
const itemIdOf = ({ id }: CollectionItem) => id;

function answerMove({ pathname }: URL, move: PositionOrderInput): Response {
  const [, orderId] = /^\/api\/orders\/([^/]+)\/items\/order$/u.exec(pathname) ?? [];
  if (orderId !== undefined) arrange(orderItems.get(orderId) ?? [], itemIdOf, move);
  else if (pathname === "/api/orders/order") arrange(orders, orderIdOf, move);
  else arrange(collection, itemIdOf, move);
  return new Response("Moved");
}

/** What the server answers a request to `url`, a PUT with `change` as its body. */
export function answer(url: URL, change?: Change): Response {
  const [, resource, id = "", items] =
    /^\/api\/(orders|collection)\/([^/]+)(\/items)?/u.exec(url.pathname) ?? [];
  const isList = id === "ids" || id === "rows";
  if (resource === "collection") {
    if (isList) return answerList(url, collection, asListed);
    const item = [collection, ...orderItems.values()].flat().find((each) => each.id === id);
    if (item) Object.assign(item, change);
    return new Response("Collection item updated successfully");
  }
  if (resource === "orders" && !url.pathname.endsWith("/item-releases")) {
    if (isList) return answerList(url, orders, orderAsListed);
    const order = orders.find((each) => each.orderId === id);
    if (items) return answerList(url, orderItems.get(id) ?? [], asListed);
    if (order && change?.order) {
      order.total += (change.order.shippingFee ?? order.shippingFee) - order.shippingFee;
      Object.assign(order, change.order);
      return new Response("Order updated successfully");
    }
    if (order) return Response.json(order);
  }
  if (resource === "orders") return Response.json([]);
  return Response.json({ shops: [], tags: [], scales: [], lists: [] });
}

/** Answers the page's requests from 2,000 Orders and 2,000 Collection Items held in memory. */
export function serveLists(): void {
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(`${request.method} ${url.pathname}${url.search}`);
      const change = request.method === "PUT" ? await request.json() : undefined;
      await new Promise((resolve) => {
        setTimeout(resolve, window.latency);
      });
      if (change && url.pathname.endsWith("/order")) return answerMove(url, change);
      return answer(url, change);
    },
    { preconnect: () => {} },
  );
}
