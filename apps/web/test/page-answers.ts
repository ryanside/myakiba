import { collectionItem } from "./collection-item";
import { uncutColumns } from "./kanban-columns";
import { order } from "./order";

const saved = { ...order, orderId: "od-1", title: "Alpha preorder" };
const card = { ...order, title: "Alpha preorder", itemImages: [] };
const board = { orders: [card], ...uncutColumns([card]) };
export const amiami = { shop: "AmiAmi", itemCount: 3, totalSpent: 3000 };
const figure = { id: "item-1", externalId: 101, title: "Hatsune Miku", image: null };
const headline = { spend: 3000, undatedSpend: { orders: 0, items: 0 } };
const kpis = { uniqueCount: 1, totalItemCount: 3, totalSpent: 3000, averageSpent: 1000 };

export const shopRow = {
  id: "shop-1",
  shop: "AmiAmi",
  spend: 3000,
  share: 1,
  scope: "collection",
  itemCount: 3,
  averageItemCost: 1000,
} as const;

export const ANSWERS = new Map<string, object>(
  Object.entries({
    "/api/version": { buildId: "" },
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
    "/api/orders/ids": {
      ids: [saved.orderId],
      head: [saved],
      totalCount: 1,
      totalSpent: 0,
      activeOrders: 1,
      unpaidCosts: 1000,
    },
    "/api/orders/rows": [saved],
    "/api/orders/od-1": saved,
    "/api/orders/od-1/items/ids": { ids: [], head: [], totalCount: 0 },
    "/api/collection/ids": {
      ids: ["collection-1"],
      head: [collectionItem()],
      totalCount: 1,
      totalValue: 3000,
      paidItemCount: 1,
      totalItemsThisMonth: 0,
    },
    "/api/collection/rows": [collectionItem()],
    "/api/calendar": { view: "items", month: 1, year: 2026, items: [] },
    "/api/calendar/wishlist": [],
    "/api/calendar/money": { orderCount: 1, orderTotal: 1000, unpaidCosts: 1000 },
    "/api/add/items": { items: [] },
    "/api/search/entries/names": {
      entries: [{ id: "e-1", name: "Good Smile", category: "Companies" }],
    },
    "/api/lists": { items: [], totalCount: 0 },
    "/api/lists/targets/holding": { lists: [] },
    "/api/orders/od-1/items": { items: [collectionItem()], totalCount: 1 },
    "/api/orders/od-1/item-releases": [
      { releaseDate: { start: "2026-06-01", precision: "month" }, itemImage: null },
    ],
    "/api/lists/targets/options": { lists: [{ id: "l1", title: "Grails", memberCount: 0 }] },
  }),
);
