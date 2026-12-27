import type { OrderStatus } from "@myakiba/contracts/shared/types";
import type { DashboardKanbanOrder, MonthlyData } from "@/queries/dashboard";

const cards = (status: OrderStatus, count: number): DashboardKanbanOrder[] =>
  Array.from({ length: count }, (_, index) => ({
    orderId: `${status}-${index}`,
    title: `${status} ${index}`,
    shop: "AmiAmi",
    status,
    paid: index % 2 === 0,
    releaseDate: null,
    orderDate: "2026-01-05",
    paymentDate: null,
    shippingDate: null,
    collectionDate: null,
    itemImages: [],
    total: 10_000 + index,
    shippingFee: 0,
    taxes: 0,
    duties: 0,
    tariffs: 0,
    miscFees: 0,
  }));

const perColumn = Number(new URLSearchParams(window.location.search).get("cards") ?? 6);
const answersAfterMs = Number(
  new URLSearchParams(window.location.search).get("answersAfterMs") ?? 0,
);
const overdue: Partial<DashboardKanbanOrder> = {
  title: "Hatsune Miku 16th Anniversary Kimono Version 1/7 Scale Figure with Bonus",
  shop: "Good Smile Company Official Online Shop",
  releaseDate: { start: "2024-05-01", precision: "month" },
};
let board: DashboardKanbanOrder[] = [
  ...cards("Ordered", perColumn).map((card, index) =>
    index === 1 ? { ...card, ...overdue } : card,
  ),
  ...cards("Shipped", perColumn),
  ...cards("Owned", perColumn),
];

const countOf = (status: OrderStatus) => board.filter((order) => order.status === status).length;

const writes: unknown[] = [];

declare global {
  interface Window {
    writes: unknown[];
  }
}

const shops = [
  { shopName: "AmiAmi", orderCount: 3, totalAmount: 30_000 },
  { shopName: "Solaris Japan", orderCount: 2, totalAmount: 20_000 },
];

const month = (): MonthlyData => ({
  itemCount: 12,
  orderCount: 5,
  unpaidOrderCount: 2,
  paidAmount: 30_000,
  unpaidAmount: 20_000,
  shopBreakdown: shops,
  costBreakdown: { items: 45_000, shipping: 5000, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
  orders: board,
  columnTotals: {
    Ordered: countOf("Ordered"),
    Shipped: countOf("Shipped"),
    Owned: countOf("Owned"),
  },
});

function answer(url: URL): Response {
  if (url.pathname === "/api/dashboard/monthly") return Response.json(month());
  if (url.pathname !== "/api/dashboard")
    return Response.json({ releaseCalendar: { releases: [] } });
  return Response.json({
    collectionStats: { totalItems: 0, totalSpent: 0 },
    categoriesOwned: [],
    orders: board,
    columnTotals: {
      Ordered: countOf("Ordered"),
      Shipped: countOf("Shipped"),
      Owned: countOf("Owned"),
    },
    ordered: { lastMonth: 2, withNoReleaseDate: 0 },
    ownedSince: "2026-11-24",
    ordersSummary: {
      totalActiveOrderCount: 0,
      totalShippingAllTime: 0,
      totalTaxesAllTime: 0,
      totalDutiesAllTime: 0,
      totalTariffsAllTime: 0,
      totalMiscFeesAllTime: 0,
    },
    unpaidOrderCount: 0,
    unpaidCosts: 0,
    monthlyOrders: [],
  });
}

function place(movedId: string, anchorId: string, placement: "before" | "after"): void {
  const moved = board.filter((order) => order.orderId === movedId);
  const rest = board.filter((order) => order.orderId !== movedId);
  const anchor = rest.findIndex((order) => order.orderId === anchorId);
  board = rest.toSpliced(anchor + (placement === "after" ? 1 : 0), 0, ...moved);
}

export function serveBoard(): void {
  window.writes = writes;
  window.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (request.method === "GET") {
        await new Promise((resolve) => {
          setTimeout(resolve, answersAfterMs);
        });
        return answer(url);
      }
      const body = await request.json();
      writes.push({ method: request.method, path: url.pathname, body });
      const [, orderId = ""] = /^\/api\/orders\/([^/]+)/u.exec(url.pathname) ?? [];
      const change = body.order ?? (body.status && { status: body.status });
      board = board.map((order) => (order.orderId === orderId ? { ...order, ...change } : order));
      if (body.anchorId) place(orderId, body.anchorId, body.placement);
      return Response.json("Order updated successfully");
    },
    { preconnect: () => {} },
  );
}
