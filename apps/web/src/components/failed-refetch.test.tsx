import { afterEach, expect, test } from "bun:test";
import { Result } from "better-result";
import { QueryClient } from "@tanstack/react-query";
import type { AnyRoute } from "@tanstack/react-router";
import { act, cleanup, screen, waitFor } from "@testing-library/react";
import { format } from "date-fns";
import userEvent from "@testing-library/user-event";
import { Route as analyticsRoute } from "@/routes/(app)/analytics";
import { Route as sectionRoute } from "@/routes/(app)/analytics_.$sectionName";
import { Route as dashboardRoute } from "@/routes/(app)/dashboard";
import { Route as expensesRoute } from "@/routes/(app)/expenses";
import { Route as itemRoute } from "@/routes/(app)/item_.$externalId";
import { Route as itemDatabaseRoute } from "@/routes/(app)/items";
import { Route as listRoute } from "@/routes/(app)/lists_.$listId";
import { ExpandedRowContent } from "./analytics/section-expanded-row";
import { SectionRelationships } from "./analytics/section-relationships";
import { PopoverReleaseDateCell } from "./cells/popover-release-date-cell";
import { ShopTableRowExpansion } from "./expenses/shop-table-row-expansion";
import { AddToListsDialog } from "./lists/add-to-lists-dialog";
import { OrderItemSubDataGrid } from "./orders/order-item-sub-data-grid";
import { OrderPendingContext } from "./orders/order-pending-context";
import { renderAppRoute, stubFetch } from "../../test/app-route";
import type { AppPage } from "../../test/app-route";
import { collectionItem } from "../../test/collection-item";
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
const figure = { id: "item-1", externalId: 101, title: "Hatsune Miku", image: null };
const headline = { spend: 3000, undatedSpend: { orders: 0, items: 0 } };
const kpis = { uniqueCount: 1, totalItemCount: 3, totalSpent: 3000, averageSpent: 1000 };

const shopRow = {
  id: "shop-1",
  shop: "AmiAmi",
  spend: 3000,
  share: 1,
  scope: "collection",
  itemCount: 3,
  averageItemCost: 1000,
} as const;

const ANSWERS = new Map<string, object>(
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
    "/api/analytics/shops/items": {
      items: [figure],
      totalCount: 1,
    },
    "/api/analytics/shops/relationships": {
      items: [{ ...amiami, id: "entry-1", name: "Good Smile Company", previewItems: [figure] }],
      totalCount: 1,
    },
    "/api/expenses/filter-options": { shopOptions: ["AmiAmi"] },
    "/api/expenses/collection": {
      headline,
      summary: { spend: 3000 },
      kpis: { itemCount: 3, averageItemCost: 1000, shopCount: 1 },
      breakdown: [],
      months: [],
    },
    "/api/expenses/shops": { items: [shopRow], totalCount: 1 },
    "/api/expenses/shops/shop-1/expansion": {
      scope: "collection",
      items: [{ ...figure, itemId: "item-1", collectionId: "collection-1" }],
    },
    "/api/search/items": {
      items: [
        {
          ...figure,
          itemId: "item-1",
          category: null,
          latestRelease: null,
          collectionCount: 0,
          onOrderCount: 0,
          wishlisted: false,
        },
      ],
      totalCount: 1,
    },
    "/api/item/101": {
      item: {
        ...figure,
        mfcTitle: null,
        category: "Prepainted",
        entries: [],
        numbering: null,
        scale: null,
        version: [],
        releases: [],
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
      isWishlisted: false,
    },
    "/api/item/101/collection": {
      collection: [collectionItem({ orderId: "od-1", status: "Ordered" })],
    },
    "/api/orders/od-1/items": { items: [collectionItem()], totalCount: 1 },
    "/api/orders/od-1/item-releases": [
      { releaseDate: { start: "2026-06-01", precision: "month" }, itemImage: null },
    ],
    "/api/lists/targets/options": { lists: [{ id: "l1", title: "Grails", memberCount: 0 }] },
  }),
);

const inPage = (component: AppPage["component"]): AppPage => ({
  path: "/part",
  component,
  validateSearch: undefined,
});

const pageOf = (path: AppPage["path"], { options }: AnyRoute): AppPage => {
  if (!options.component) throw new Error(`${path} has no component`);
  return { path, component: options.component, validateSearch: options.validateSearch };
};

const shows = (text: string) => document.body.innerHTML.includes(text);

let isDown = false;
let asked: string[] = [];

async function open(page: AppPage, url: string, loaded: string) {
  isDown = false;
  asked = [];
  stubFetch((request) => {
    asked.push(request.url);
    const answer = ANSWERS.get(new URL(request.url).pathname);
    if (isDown || !answer) return new Response("Internal failure", { status: 500 });
    return Response.json(answer);
  });
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderAppRoute(url, [page], queryClient);
  await waitFor(() => expect(shows(loaded)).toBe(true));
}

test("the Dashboard's month is in English, whatever the currency", async () => {
  stubFetch(() => new Response("Internal failure", { status: 500 }));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  await renderAppRoute("/dashboard?tab=monthly", [dashboard], queryClient, { currency: "THB" });

  const heading = await screen.findByRole("heading", { level: 1 });
  expect(heading.textContent).toBe(format(new Date(), "MMM yyyy"));
});

async function failEveryRead() {
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  isDown = true;
  await act(async () => {
    await queryClient.invalidateQueries();
    await Bun.sleep(10);
  });
}

const dashboard = pageOf("/dashboard", dashboardRoute);
const expenses = pageOf("/expenses", expensesRoute);
const money = { currency: "USD", locale: "en-US", dateFormat: "MM/DD/YYYY" } as const;
const noop = async () => Result.ok();

test.each([
  ["The Dashboard's Overview", dashboard, "/dashboard", "Alpha preorder"],
  ["The Dashboard's Monthly", dashboard, "/dashboard?tab=monthly", "Alpha preorder"],
  ["Analytics", pageOf("/analytics", analyticsRoute), "/analytics", "AmiAmi"],
  [
    "An Analytics section",
    pageOf("/analytics_/$sectionName", sectionRoute),
    "/analytics_/shops",
    "AmiAmi",
  ],
  [
    "An Analytics row's items",
    inPage(() => (
      <ExpandedRowContent row={{ id: null, name: "AmiAmi", ...amiami }} sectionName="shops" />
    )),
    "/part",
    "Hatsune Miku",
  ],
  [
    "An Analytics row's relationships",
    inPage(() => <SectionRelationships match="AmiAmi" sectionName="shops" />),
    "/part",
    "Good Smile Company",
  ],
  [
    "An Expenses shop's items",
    inPage(() => <ShopTableRowExpansion row={shopRow} filters={{}} {...money} />),
    "/part",
    "Hatsune Miku",
  ],
  ["The Item Database", pageOf("/items", itemDatabaseRoute), "/items", "Hatsune Miku"],
  [
    "An expanded Order's items",
    inPage(() => (
      <OrderPendingContext
        value={{ isOrderPending: () => false, isCollectionItemPending: () => false }}
      >
        <OrderItemSubDataGrid
          orderId="od-1"
          selectedOrderIdByCollectionId={new Map()}
          setSelectedOrderIdByCollectionId={() => {}}
          onEditItem={noop}
          onDeleteItem={noop}
        />
      </OrderPendingContext>
    )),
    "/part",
    "Hatsune Miku",
  ],
  [
    "The Add to List dialog",
    inPage(() => (
      <AddToListsDialog
        targets={[{ type: "item", id: "item-1" }]}
        targetTitle="Hatsune Miku"
        open
      />
    )),
    "/part",
    "Grails",
  ],
] as const)("%s stays when a read after its first one fails", async (_page, page, url, loaded) => {
  await open(page, url, loaded);
  await failEveryRead();
  expect(shows(loaded)).toBe(true);
  expect(screen.queryAllByText(/server didn't answer/u)).toHaveLength(0);
});

test("Expenses keeps its figures and the typed shop search when a later read fails", async () => {
  await open(expenses, "/expenses", "AmiAmi");
  const search = screen.getByRole<HTMLInputElement>("textbox", { name: "Search shops" });
  await userEvent.type(search, "ami");
  await waitFor(() => expect(asked.some((url) => url.includes("search=ami"))).toBe(true));
  await failEveryRead();
  expect(search.isConnected).toBe(true);
  expect(search.value).toBe("ami");
  expect(shows("AmiAmi")).toBe(true);
  expect(screen.queryAllByText(/server didn't answer/u)).toHaveLength(0);
});

test("an Order's release picker keeps its choices when a later read fails", async () => {
  await open(
    inPage(() => (
      <PopoverReleaseDateCell dateFormat="MM/DD/YYYY" value={null} orderId="od-1" onSubmit={noop} />
    )),
    "/part",
    "button",
  );
  await userEvent.click(screen.getByRole("button"));
  await screen.findByText("From item release");
  await failEveryRead();
  expect(shows("From item release")).toBe(true);
});

test("an Item page still links a copy to its Order when the Item's Orders cannot be read", async () => {
  await open(pageOf("/item_/$externalId", itemRoute), "/item_/101", "Your Collection");
  const link = await screen.findByRole("link", { name: "View Order" });
  expect(link.getAttribute("href")).toBe("/orders/od-1");
});

test("an Item page links a copy to an Order it joined when the read of the Item's Orders then fails", async () => {
  ANSWERS.set("/api/item/101/orders", { orders: [] });
  await open(pageOf("/item_/$externalId", itemRoute), "/item_/101", "Your Collection");
  await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  ANSWERS.delete("/api/item/101/orders");
  await act(() => queryClient.invalidateQueries());

  const link = await screen.findByRole("link", { name: "View Order" });
  expect(link.getAttribute("href")).toBe("/orders/od-1");
});

test("a List that cannot be read stops loading its heading", async () => {
  await open(pageOf("/lists_/$listId", listRoute), "/lists_/l1", "Couldn't load this List");
  expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("List");
  expect(document.querySelectorAll('[data-slot="skeleton"]')).toHaveLength(0);
});
