import { afterEach, expect, test } from "bun:test";
import { QueryClient } from "@tanstack/react-query";
import type { AnyRoute } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { Route as analyticsRoute } from "@/routes/(app)/analytics";
import { Route as sectionRoute } from "@/routes/(app)/analytics_.$sectionName";
import { Route as dashboardRoute } from "@/routes/(app)/dashboard";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import { uncutColumns } from "../../test/kanban-columns";
import { order } from "../../test/order";

let queryClient = new QueryClient();
afterEach(() => {
  cleanup();
  queryClient.clear();
});

const card = { ...order, title: "Alpha preorder", itemImages: [] };
const board = { orders: [card], ...uncutColumns([card]) };
const amiami = { shop: "AmiAmi", itemCount: 3, totalSpent: 3000 };
const kpis = { uniqueCount: 1, totalItemCount: 3, totalSpent: 3000, averageSpent: 1000 };

const ANSWERS = new Map(
  Object.entries({
    "/api/dashboard": {
      ...board,
      collectionStats: { totalItems: 0, totalSpent: 0 },
      categoriesOwned: [],
      ordered: { lastMonth: 2, withNoReleaseDate: 0 },
      ownedSince: "2026-11-25",
      ordersSummary: {
        totalActiveOrderCount: 1,
        totalShippingAllTime: 0,
        totalTaxesAllTime: 0,
        totalDutiesAllTime: 0,
        totalTariffsAllTime: 0,
        totalMiscFeesAllTime: 0,
      },
      unpaidOrderCount: 0,
      unpaidCosts: 0,
      monthlyOrders: [],
    },
    "/api/dashboard/monthly": {
      ...board,
      itemCount: 0,
      orderCount: 1,
      unpaidOrderCount: 0,
      paidAmount: 0,
      unpaidAmount: 0,
      shopBreakdown: [],
      costBreakdown: { items: 0, shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
    },
    "/api/dashboard/release-calendar": { releaseCalendar: { releases: [] } },
    "/api/analytics": {
      analytics: {
        entries: [],
        shops: { uniqueOwned: 1, topByCount: [amiami], topBySpend: [] },
        scales: { uniqueOwned: 0, topByCount: [], topBySpend: [] },
      },
    },
    "/api/analytics/shops": {
      analytics: { totalCount: 1, kpis, rows: [{ id: null, name: "AmiAmi", ...amiami }] },
    },
  }),
);

async function openThenFail(route: AnyRoute, path: `/${string}`, url: string, loaded: string) {
  let isDown = false;
  stubFetch((request) => {
    const answer = ANSWERS.get(new URL(request.url).pathname);
    if (isDown || !answer) return new Response("Internal failure", { status: 500 });
    return Response.json(answer);
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { component, validateSearch } = route.options;
  if (!component) throw new Error(`${path} has no component`);
  await renderAppRoute(url, [{ path, component, validateSearch }], queryClient);
  await screen.findAllByText(loaded);
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  isDown = true;
  await act(async () => {
    await queryClient.invalidateQueries();
    await Bun.sleep(10);
  });
}

test.each([
  ["The Dashboard's Overview", dashboardRoute, "/dashboard", "/dashboard", "Alpha preorder"],
  [
    "The Dashboard's Monthly",
    dashboardRoute,
    "/dashboard",
    "/dashboard?tab=monthly",
    "Alpha preorder",
  ],
  ["Analytics", analyticsRoute, "/analytics", "/analytics", "AmiAmi"],
  ["An Analytics section", sectionRoute, "/analytics_/$sectionName", "/analytics_/shops", "AmiAmi"],
] as const)(
  "%s stays when a read after its first one fails",
  async (_page, route, path, url, loaded) => {
    await openThenFail(route, path, url, loaded);
    expect(screen.queryAllByText(loaded).length).toBeGreaterThan(0);
    expect(screen.queryAllByText(/server didn't answer/u)).toHaveLength(0);
  },
);
