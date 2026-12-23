import type { Order } from "@myakiba/contracts/orders/types";

const ORDER_COUNT = 2000;
const IMAGE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="60"><rect width="40" height="60" fill="teal"/></svg>')}`;

const orders: Order[] = Array.from({ length: window.orderCount ?? ORDER_COUNT }, (_, index) => ({
  orderId: `order-${index}`,
  title: `Order ${String(index).padStart(4, "0")}`,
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
  itemCount: 2,
  images: index % 4 === 0 ? [] : [IMAGE],
  createdAt: "2026-01-05T00:00:00.000Z",
  updatedAt: "2026-01-05T00:00:00.000Z",
}));

/** Every request the page made, as its method and path with its query. */
export const requests: string[] = [];

declare global {
  interface Window {
    requests: string[];
    /** How long each answer takes, in milliseconds. */
    latency: number;
    /** How many Orders there are, when a check sets it before the page loads. */
    orderCount?: number;
    /** Forgets every answer, as a page left for long does. */
    forgetAnswers: () => void;
  }
}

const rowIds = (url: URL): string[] =>
  url.searchParams.getAll("ids").flatMap((ids) => ids.split(","));

function answer(url: URL, change: Partial<Order> | undefined): Response {
  const byId = new Map(orders.map((order) => [order.orderId, order]));
  if (url.pathname === "/api/orders/ids") {
    const search = url.searchParams.get("search") ?? "";
    const matches = orders.filter((order) => order.title.includes(search));
    if (url.searchParams.get("sort") === "title") {
      const direction = url.searchParams.get("order") === "asc" ? 1 : -1;
      matches.sort((a, b) => direction * a.title.localeCompare(b.title));
    }
    return Response.json({
      ids: matches.map((order) => order.orderId),
      head: matches.slice(0, 50),
      totalCount: matches.length,
      totalSpent: 0,
      activeOrders: 0,
      unpaidCosts: 0,
    });
  }
  if (url.pathname === "/api/orders/rows") {
    const ids = rowIds(url);
    return Response.json(ids.flatMap((id) => byId.get(id) ?? []));
  }
  const [, id = "", rest] = /^\/api\/orders\/([^/]+)(\/items)?$/u.exec(url.pathname) ?? [];
  const order = byId.get(id);
  if (rest) {
    const items = Array.from({ length: 2 }, (_, index) => ({
      id: `${id}-item-${index}`,
      orderId: id,
      itemId: `item-${index}`,
      itemExternalId: 100 + index,
      releaseId: null,
      status: "Ordered",
      itemTitle: `Item ${index} of ${id}`,
      itemImage: null,
      itemCategory: "Prepainted",
      price: 4500,
      count: 1,
      shop: "",
      orderDate: null,
      paymentDate: null,
      shippingDate: null,
      collectionDate: null,
      shippingMethod: "n/a",
      soldFor: null,
      soldDate: null,
      condition: "New",
      score: "0",
      tags: [],
      notes: "",
      releaseDate: null,
    }));
    return Response.json({ items, totalCount: items.length });
  }
  if (order && change) {
    order.total += (change.shippingFee ?? order.shippingFee) - order.shippingFee;
    Object.assign(order, change);
    return new Response("Order updated successfully");
  }
  if (order) return Response.json(order);
  return Response.json({ shops: [], tags: [], scales: [] });
}

/** Answers the page's requests from 2,000 Orders held in memory. */
export function serveOrders(): void {
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      requests.push(`${request.method} ${url.pathname}${url.search}`);
      const body = request.method === "PUT" ? await request.json() : undefined;
      await new Promise((resolve) => {
        setTimeout(resolve, window.latency);
      });
      return answer(url, body?.order);
    },
    { preconnect: () => {} },
  );
}
