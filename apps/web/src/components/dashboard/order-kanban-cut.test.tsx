import { afterEach, beforeAll, expect, mock, setDefaultTimeout, test } from "bun:test";
import { act, cleanup, render, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { Result } from "better-result";
import { useSyncExternalStore } from "react";
import type { DashboardKanbanOrder, DashboardResponse, MonthlyData } from "@/queries/dashboard";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { countByStatus } from "../../../test/kanban-columns";
import { cardsIn, drag, frame, stopDrags, stubKanbanLayout } from "../../../test/kanban-drag";

const answers: ((saved: boolean) => void)[] = [];

const realOrders = await import("@/queries/orders");
await mock.module("@/queries/orders", () => ({
  ...realOrders,
  updateOrderStatus: () =>
    new Promise((resolve) => {
      answers.push((saved) =>
        resolve(
          saved
            ? Result.ok(null)
            : Result.err(new ApiServerError({ status: 500, body: "offline", message: "offline" })),
        ),
      );
    }),
}));

const { OverviewTab } = await import("./overview-tab");
const { MonthlyTab } = await import("./monthly-tab");

setDefaultTimeout(30_000);

beforeAll(() => stubKanbanLayout(() => 100));

afterEach(async () => {
  await stopDrags();
  cleanup();
  answers.length = 0;
});

const cards = (status: OrderStatus, ids: readonly string[]): DashboardKanbanOrder[] =>
  ids.map((orderId) => ({
    orderId,
    title: orderId,
    status,
    shop: "AmiAmi",
    total: 1000,
    itemImages: [],
    releaseDate: null,
    orderDate: null,
    paymentDate: null,
    shippingDate: null,
    collectionDate: null,
    paid: false,
  }));

type Board = Pick<DashboardResponse, "orders" | "columnTotals">;

const overviewOf = (board: Board): DashboardResponse => ({
  ...board,
  collectionStats: { totalItems: 0, totalSpent: 0 },
  categoriesOwned: [],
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

const monthOf = (board: Board): MonthlyData => ({
  ...board,
  itemCount: 0,
  orderCount: 0,
  unpaidOrderCount: 0,
  paidAmount: 0,
  unpaidAmount: 0,
  shopBreakdown: [],
  costBreakdown: { items: 0, shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
});

const shown = {
  isLoading: false,
  isError: false,
  error: null,
  currency: "USD",
  locale: "en-US",
  dateFormat: "MM/DD/YYYY",
} as const;

async function renderTab(tab: "overview" | "december", first: Board) {
  const client = new QueryClient({ defaultOptions: { queries: { enabled: false } } });
  let fetched = { board: first, at: 1 };
  let onFetched = () => {};
  const useFetched = () =>
    useSyncExternalStore(
      (notify) => {
        onFetched = notify;
        return () => {};
      },
      () => fetched,
    );
  function Tab() {
    const { board, at } = useFetched();
    return tab === "overview" ? (
      <OverviewTab data={overviewOf(board)} dataUpdatedAt={at} {...shown} />
    ) : (
      <MonthlyTab data={monthOf(board)} dataUpdatedAt={at} month={12} year={2026} {...shown} />
    );
  }
  const root = createRootRoute();
  const tabRoute = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: Tab,
  });
  const ordersRoute = createRoute({
    getParentRoute: () => root,
    path: "/orders",
    validateSearch: ordersPageSearchSchema,
  });
  const router = createRouter({
    routeTree: root.addChildren([tabRoute, ordersRoute]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await frame();
  return {
    router,
    refetchLands: async (board: Board) => {
      fetched = { board, at: fetched.at + 1 };
      act(() => onFetched());
      await frame();
    },
  };
}

const column = (status: OrderStatus) => {
  const element = document.querySelector<HTMLElement>(
    `[data-slot="kanban-column"][data-value="${status}"]`,
  );
  if (!element) throw new Error(`no ${status} column`);
  return within(element);
};

const linkIn = (status: OrderStatus) => column(status).queryByRole("link", { name: /^View / });

const badgeOf = (status: OrderStatus) =>
  document.querySelector(`[data-slot="kanban-column"][data-value="${status}"] [data-slot="badge"]`)
    ?.textContent;

const handleOf = (orderId: string) => {
  const handle = document.querySelector(
    `[data-value="${orderId}"] [data-slot="kanban-item-handle"]`,
  );
  if (!handle) throw new Error(`no drag handle for ${orderId}`);
  return handle;
};

const answer = async (saved: boolean) => {
  await act(async () => answers.shift()?.(saved));
  await frame();
};

test("a column that shows every Order says nothing more", async () => {
  const orders = [...cards("Ordered", ["miku"]), ...cards("Shipped", ["rin"])];
  await renderTab("overview", { orders, columnTotals: countByStatus(orders) });

  expect(badgeOf("Ordered")).toBe("1");
  expect(screen.queryByText(/not shown/)).toBeNull();
  expect(screen.queryByRole("link", { name: /^View / })).toBeNull();
});

test("a cut Overview column counts every Order and links to the Orders page that lists them", async () => {
  const { router } = await renderTab("overview", {
    orders: [
      ...cards("Ordered", ["miku"]),
      ...cards("Shipped", ["rin"]),
      ...cards("Owned", ["luka"]),
    ],
    columnTotals: { Ordered: 13, Shipped: 1, Owned: 6 },
  });

  expect(badgeOf("Ordered")).toBe("13");
  expect(column("Ordered").queryByText("12 more not shown")).not.toBeNull();
  expect(linkIn("Ordered")?.textContent).toBe("View Ordered orders");
  expect(linkIn("Shipped")).toBeNull();
  expect(column("Owned").queryByText("5 more not shown")).not.toBeNull();
  expect(linkIn("Owned")?.textContent).toBe("View Owned orders");

  await act(async () => linkIn("Ordered")?.click());
  expect(router.state.location.pathname).toBe("/orders");
  expect(router.state.location.search).toEqual({ status: ["Ordered"] });
});

test.each([
  ["Ordered", { releaseDateStart: "2026-12-01", releaseDateEnd: "2026-12-31" }],
  ["Shipped", { releaseDateStart: "2026-12-01", releaseDateEnd: "2026-12-31" }],
  ["Owned", { colDateStart: "2026-12-01", colDateEnd: "2026-12-31" }],
] as const)(
  "a cut %s column on the Monthly board links to that month's Orders",
  async (status, dates) => {
    const { router } = await renderTab("december", {
      orders: cards(status, ["miku"]),
      columnTotals: { Ordered: 0, Shipped: 0, Owned: 0, [status]: 4 },
    });

    expect(column(status).queryByText("3 more not shown")).not.toBeNull();
    expect(linkIn(status)?.textContent).toBe(`View ${status} orders`);
    await act(async () => linkIn(status)?.click());
    expect(router.state.location.search).toEqual({ status: [status], ...dates });
  },
);

test("a card dropped into a cut column keeps its place, and every count follows it", async () => {
  const { refetchLands } = await renderTab("overview", {
    orders: [...cards("Ordered", ["miku", "luka"]), ...cards("Shipped", ["rin", "len"])],
    columnTotals: { Ordered: 5, Shipped: 7, Owned: 0 },
  });

  await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
  const dropped = [cardsIn("Shipped"), badgeOf("Ordered"), badgeOf("Shipped")];
  await answer(true);
  await refetchLands({
    orders: [...cards("Ordered", ["luka", "kaito"]), ...cards("Shipped", ["miku", "rin"])],
    columnTotals: { Ordered: 4, Shipped: 8, Owned: 0 },
  });

  expect(dropped).toEqual([["rin", "miku", "len"], "4", "8"]);
  expect([cardsIn("Ordered"), badgeOf("Ordered")]).toEqual([["luka", "kaito"], "4"]);
  expect([cardsIn("Shipped"), badgeOf("Shipped")]).toEqual([["rin", "miku"], "8"]);
  expect(column("Shipped").queryByText("6 more not shown")).not.toBeNull();
});

test("a failed drop into a cut column puts the card and every count back", async () => {
  await renderTab("overview", {
    orders: [...cards("Ordered", ["miku", "luka"]), ...cards("Shipped", ["rin"])],
    columnTotals: { Ordered: 5, Shipped: 7, Owned: 0 },
  });

  await drag(handleOf("miku"), { x: 100, y: 10 }, { x: 400, y: 150 });
  await answer(false);

  expect([cardsIn("Ordered"), badgeOf("Ordered")]).toEqual([["miku", "luka"], "5"]);
  expect([cardsIn("Shipped"), badgeOf("Shipped")]).toEqual([["rin"], "7"]);
});

test("a card dropped where its month does not list it leaves the link true and goes with the refetch", async () => {
  const shipped = cards("Shipped", ["rin"]);
  const { refetchLands } = await renderTab("december", {
    orders: [...shipped, ...cards("Owned", ["miku"])],
    columnTotals: { Ordered: 0, Shipped: 2, Owned: 1 },
  });

  await drag(handleOf("miku"), { x: 700, y: 10 }, { x: 400, y: 150 });
  await answer(true);
  const saved = [cardsIn("Shipped"), linkIn("Shipped")?.textContent];
  await refetchLands({ orders: shipped, columnTotals: { Ordered: 0, Shipped: 2, Owned: 0 } });

  expect(saved).toEqual([["rin", "miku"], "View Shipped orders"]);
  expect([cardsIn("Shipped"), badgeOf("Shipped")]).toEqual([["rin"], "2"]);
  expect(column("Shipped").queryByText("1 more not shown")).not.toBeNull();
});
