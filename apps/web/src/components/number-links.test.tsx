import { afterEach, expect, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  defaultParseSearch,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import { toast, Toaster } from "@/components/ui/toast";
import { expenses } from "@/data/resources/expenses";
import * as itemResource from "@/data/resources/item";
import type { DashboardResponse, MonthlyData } from "@/queries/dashboard";
import { signedInSession } from "../../test/session";
import { MonthlyTab } from "./dashboard/monthly-tab";
import { OverviewTab } from "./dashboard/overview-tab";
import CollectionTab from "./expenses/collection/collection-tab";
import { SpendHeadline } from "./expenses/dashboard-shell";
import { ShopTableRowExpansion } from "./expenses/shop-table-row-expansion";
import { ItemDetails } from "./item/item-details";
import type { ItemDetail } from "./item/types";

afterEach(() => {
  toast.close();
});

async function renderInApp(
  ui: ReactNode,
  client = new QueryClient({ defaultOptions: { queries: { enabled: false } } }),
) {
  const root = createRootRoute({
    component: () => (
      <>
        <main tabIndex={-1}>
          <Outlet />
        </main>
        <Toaster />
      </>
    ),
  });
  const layout = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: signedInSession() }),
  });
  const page = (path: string) =>
    createRoute({ getParentRoute: () => layout, path, component: () => <p>{path}</p> });
  const router = createRouter({
    routeTree: root.addChildren([
      layout.addChildren([
        createRoute({ getParentRoute: () => layout, path: "/", component: () => ui }),
        ...["/collection", "/orders", "/expenses", "/item/$externalId"].map(page),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await router.load();
  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

const opened = (name: string | RegExp, role: "link" | "button" = "link") => {
  const link = screen.getByRole(role, { name });
  const { pathname, search } = new URL(link.getAttribute("href") ?? "", "http://myakiba.test");
  return { page: pathname, search: defaultParseSearch(search) };
};

const shown = {
  dataUpdatedAt: 0,
  isLoading: false,
  isError: false,
  error: null,
  currency: "USD",
  locale: "en-US",
  dateFormat: "MM/DD/YYYY",
} as const;

const dashboard = {
  collectionStats: { totalItems: 4, totalSpent: 1000 },
  categoriesOwned: [],
  orders: [],
  ordersSummary: {
    totalActiveOrderCount: 2,
    totalShippingAllTime: 0,
    totalTaxesAllTime: 0,
    totalDutiesAllTime: 0,
    totalTariffsAllTime: 0,
    totalMiscFeesAllTime: 0,
  },
  unpaidOrderCount: 3,
  unpaidCosts: 3600,
  columnTotals: { Ordered: 0, Shipped: 0, Owned: 0 },
  ordered: { lastMonth: 8, withNoReleaseDate: 0 },
  ownedSince: "2026-05-02",
  monthlyOrders: [],
} satisfies DashboardResponse;

test("each Dashboard Overview card opens the page that lists what it counts", async () => {
  await renderInApp(<OverviewTab {...shown} data={dashboard} />);

  expect(opened(/^Total Items\s*4\s*in Collection$/)).toEqual({ page: "/collection", search: {} });
  expect(opened(/^Total Spent\s*\$10\.00\s*in Expenses$/)).toEqual({
    page: "/expenses",
    search: { range: "all-time" },
  });
  expect(opened(/^Active Orders\s*2\s*in Orders$/)).toEqual({
    page: "/orders",
    search: { status: ["Ordered", "Shipped"] },
  });
  expect(opened(/^Unpaid Costs\s*\$36\.00\s*3 orders\s*in Orders$/)).toEqual({
    page: "/orders",
    search: { paid: false },
  });
});

const monthly = {
  itemCount: 7,
  orderCount: 2,
  unpaidOrderCount: 1,
  paidAmount: 1100,
  unpaidAmount: 2020,
  shopBreakdown: [],
  costBreakdown: { items: 0, shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
  orders: [],
  columnTotals: { Ordered: 0, Shipped: 0, Owned: 0 },
} satisfies MonthlyData;

test("each Dashboard Monthly card of Orders opens the shown month's Orders", async () => {
  await renderInApp(<MonthlyTab {...shown} data={monthly} month={2} year={2028} />);

  const february = { releaseDateStart: "2028-02-01", releaseDateEnd: "2028-02-29" };
  expect(opened(/^Total Orders\s*2\s*in Orders$/)).toEqual({ page: "/orders", search: february });
  expect(opened(/^Paid Costs/)).toEqual({ page: "/orders", search: { ...february, paid: true } });
  expect(opened(/^Unpaid Costs\s*\$20\.20\s*1 order\s*in Orders$/)).toEqual({
    page: "/orders",
    search: { ...february, paid: false },
  });
  expect(screen.queryByRole("link", { name: /Total Items/ })).toBeNull();
});

test("a card is no link until its number is in", async () => {
  await renderInApp(<OverviewTab {...shown} isLoading data={undefined} />);

  expect(screen.getByText("Total Items")).toBeTruthy();
  expect(screen.queryByRole("link", { name: /Total|Orders|Costs/ })).toBeNull();
});

test.each([
  { orders: 300_000, items: 80_000, text: "$3,000.00 in Orders and $800.00 in Collection" },
  { orders: 300_000, items: 0, text: "$3,000.00 in Orders" },
  { orders: 0, items: 80_000, text: "$800.00 in Collection" },
])("the Undated Spend line reads $text and opens each part", async ({ orders, items, text }) => {
  const { container } = await renderHeadline({ orders, items });

  expect(container.textContent).toContain(`${text} not included (no date)`);
  if (orders > 0) {
    expect(opened("$3,000.00 in Orders")).toEqual({
      page: "/orders",
      search: { paid: true, undated: true, shop: ["HLJ"] },
    });
  }
  if (items > 0) {
    expect(opened("$800.00 in Collection")).toEqual({
      page: "/collection",
      search: { undated: true, shop: ["HLJ"] },
    });
  }
  expect(screen.getAllByRole("link")).toHaveLength(Number(orders > 0) + Number(items > 0));
});

test("a headline with no Undated Spend shows no line", async () => {
  await renderHeadline({ orders: 0, items: 0 });

  expect(screen.queryByText(/not included/)).toBeNull();
});

async function renderHeadline(undatedSpend: { readonly orders: number; readonly items: number }) {
  await renderInApp(
    <SpendHeadline
      headline={{ spend: 190_000, undatedSpend }}
      shop={["HLJ"]}
      isLoading={false}
      currency="USD"
      locale="en-US"
    />,
  );
  return { container: screen.getByRole("main") };
}

const inShop = (shop: string) => ({
  id: shop ? `shop:${shop}` : "unassigned",
  shop,
  spend: 100,
  share: 100,
});
const noFees = { shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 };

const expandedShop = {
  collection: {
    page: "/collection",
    row: { scope: "collection", itemCount: 1, averageItemCost: 100 },
    data: { scope: "collection", items: [] },
  },
  orders: {
    page: "/orders",
    row: { scope: "orders", orderCount: 1, averageOrder: 100, orderItemCount: 1, fees: 0 },
    data: { scope: "orders", feeBreakdown: noFees, topOrders: [] },
  },
  shipping: {
    page: "/orders",
    row: { scope: "shipping", orderCount: 1, averageShipping: 100 },
    data: { scope: "shipping", methods: [], topOrders: [] },
  },
} as const;

async function renderExpandedShop(
  scope: keyof typeof expandedShop,
  shop: string,
  filters: ExpenseFilters,
) {
  const { data } = expandedShop[scope];
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  const row = { ...inShop(shop), ...expandedShop[scope].row };
  client.setQueryData(
    expenses.shopExpansion.key({ shopId: row.id, filters: { scope, ...filters } }),
    data,
  );
  await renderInApp(
    <ShopTableRowExpansion
      row={row}
      filters={filters}
      currency="USD"
      locale="en-US"
      dateFormat="MM/DD/YYYY"
    />,
    client,
  );
}

test.each([
  { scope: "collection", shop: "Foo, Inc." },
  { scope: "collection", shop: "" },
  { scope: "orders", shop: "Foo, Inc." },
  { scope: "orders", shop: "" },
  { scope: "shipping", shop: "Foo, Inc." },
  { scope: "shipping", shop: "" },
] as const)(
  "View all in the $scope row of Shop '$shop' opens that Shop's records alone",
  async ({ scope, shop }) => {
    await renderExpandedShop(scope, shop, {});

    expect(opened("View all", "button")).toMatchObject({
      page: expandedShop[scope].page,
      search: { shop: [shop] },
    });
  },
);

test.each(["orders", "shipping"] as const)(
  "View all in the %s row leaves out the Unpaid Orders the row does not count",
  async (scope) => {
    await renderExpandedShop(scope, "HLJ", {});

    expect(opened("View all", "button").search).toEqual({ shop: ["HLJ"], paid: true });
  },
);

const in2026 = { dateStart: "2026-01-01", dateEnd: "2026-12-31" };
const spentIn2026 = { expenseDateStart: "2026-01-01", expenseDateEnd: "2026-12-31" };

test.each(["collection", "orders", "shipping"] as const)(
  "View all in the %s row keeps the range by Realized Expense Date",
  async (scope) => {
    await renderExpandedShop(scope, "HLJ", in2026);

    expect(opened("View all", "button").search).toMatchObject({ shop: ["HLJ"], ...spentIn2026 });
  },
);

test("each number on the Expenses Collection tab opens the items spent in its range", async () => {
  await renderInApp(
    <CollectionTab
      {...shown}
      data={{
        headline: { spend: 0, undatedSpend: { orders: 0, items: 0 } },
        summary: { spend: 1200 },
        kpis: { itemCount: 5, averageItemCost: 300, shopCount: 2 },
        breakdown: [{ category: "Prepainted", count: 4, spend: 1000, percentage: 100 }],
        months: [],
      }}
      filters={{ ...in2026, shop: ["HLJ"] }}
      onOpenYear={() => {}}
    />,
  );

  const counted = { shop: ["HLJ"], ...spentIn2026 };
  for (const number of ["5", "$3.00", "2"]) {
    expect(opened(number)).toEqual({ page: "/collection", search: counted });
  }
  expect(opened(/^Prepainted/)).toEqual({
    page: "/collection",
    search: { category: ["Prepainted"], ...counted },
  });
});

const entry = (fields: Partial<ItemDetail["entries"][number]>): ItemDetail["entries"][number] => ({
  id: "entry-miku",
  category: "Characters",
  name: "Hatsune Miku",
  roles: [],
  sourceLabel: null,
  materialPercentage: null,
  inCollection: true,
  ...fields,
});

test("an Item Entry badge opens Collection filtered to it, unless nothing there has it", async () => {
  const item: ItemDetail = {
    id: "item-miku",
    externalId: 1,
    title: "Miku",
    mfcTitle: null,
    numbering: null,
    category: "Prepainted",
    version: [],
    scale: "1/7",
    height: null,
    width: null,
    depth: null,
    image: null,
    updatedAt: new Date("2026-10-01T00:00:00.000Z"),
    releases: [],
    entries: [
      entry({}),
      entry({ id: "entry-gsc", category: "Companies", name: "GSC", roles: ["Manufacturer"] }),
      entry({ id: "entry-rin", name: "Kagamine Rin", inCollection: false }),
    ],
  };
  await renderInApp(<ItemDetails item={item} isLoading={false} />);

  expect(opened("Hatsune Miku in Collection")).toEqual({
    page: "/collection",
    search: { entries: ["entry-miku"] },
  });
  expect(opened("GSC (Manufacturer) in Collection")).toEqual({
    page: "/collection",
    search: { entries: ["entry-gsc"] },
  });
  expect(screen.getByText("Kagamine Rin").closest("a")).toBeNull();

  const badges = [...document.querySelectorAll('[data-slot="badge"]')];
  const withArrow = badges.filter((badge) => badge.querySelector("svg"));
  expect(withArrow.map((badge) => badge.tagName)).toEqual(["A", "A"]);
});

const cleared = (count: number) =>
  itemResource.refreshWarningWithView(98_777, {
    picture: count > 0 ? "absent" : "over_quota",
    selections: { moved: 0, cleared: count },
  });

test("a refresh that cleared releases opens the Item that lists them, then drops its link", async () => {
  const router = await renderInApp(<p>Add page</p>);
  act(() => {
    toast.add({ type: "warning", ...cleared(2) });
  });

  const link = await screen.findByRole("link", { name: "View" });
  expect(link.getAttribute("href")).toBe("/item/98777");
  fireEvent.click(link);

  await waitFor(() => expect(router.state.location.pathname).toBe("/item/98777"));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("main")));
  expect(screen.queryByRole("link", { name: "View" })).toBeNull();
  expect(screen.getByText("2 release dates cleared. Edit to choose one.")).toBeTruthy();
});

test("a Cmd+click on View leaves this page as it is", async () => {
  const router = await renderInApp(<p>Add page</p>);
  act(() => {
    toast.add({ type: "warning", ...cleared(1) });
  });

  fireEvent.click(await screen.findByRole("link", { name: "View" }), { metaKey: true });

  await act(async () => {});
  expect(router.state.location.pathname).toBe("/");
});

test("the Item page's own refresh that cleared releases offers no button", async () => {
  await renderInApp(<p>Add page</p>);
  const warning = itemResource.refreshWarning(98_777, {
    picture: "absent",
    selections: { moved: 0, cleared: 2 },
  });
  act(() => {
    toast.add({ type: "warning", ...warning });
  });

  const title = await screen.findByText("Item details refreshed");
  const box = title.closest<HTMLElement>("[data-slot='toast']");
  expect(box?.querySelectorAll("a, button:not([data-slot='toast-close'])")).toHaveLength(0);
});

test("a refresh that cleared no release has nothing to open", async () => {
  await renderInApp(<p>Add page</p>);
  act(() => {
    toast.add({ type: "warning", ...cleared(0) });
  });

  expect(await screen.findByText("New picture not saved")).toBeTruthy();
  expect(screen.queryByRole("link")).toBeNull();
});
