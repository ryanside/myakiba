import type { ItemDatabaseItem, SearchCommandData } from "@myakiba/contracts/search/schema";
import type { CalendarItemsResponse, CalendarOrdersResponse } from "@/queries/calendar";
import type { DashboardResponse, MonthlyData } from "@/queries/dashboard";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import { answer as answerList } from "../ordered-list/backend";

export const LONG_LIST_TITLE = "Things to sell before moving to the new apartment in spring";
const DESCRIPTION =
  "Everything I still want to find at a fair price, sorted by how much I would regret missing it.";
export const ITEM_TITLE =
  "Frieren: Beyond Journey's End - Frieren - Beautiful Moonlight Anniversary Dress Another Color Edition - 1/7 (Alter)";
const SEVEN_DIGITS = 124_651_500;

const columnTotals = { Ordered: 0, Shipped: 0, Owned: 0 };
const FIRST_CHART_MONTH = 10;
const dashboard: DashboardResponse = {
  collectionStats: { totalItems: 56, totalSpent: SEVEN_DIGITS },
  categoriesOwned: [{ name: "Prepainted", count: 22, totalValue: SEVEN_DIGITS }],
  orders: [],
  columnTotals,
  ordered: { lastMonth: 2, withNoReleaseDate: 0 },
  ownedSince: "2026-11-29",
  ordersSummary: {
    totalActiveOrderCount: 27,
    totalShippingAllTime: 0,
    totalTaxesAllTime: 0,
    totalDutiesAllTime: 0,
    totalTariffsAllTime: 0,
    totalMiscFeesAllTime: 0,
  },
  unpaidOrderCount: 19,
  unpaidCosts: SEVEN_DIGITS,
  monthlyOrders: Array.from({ length: 12 }, (_, index) => ({
    year: 2026 + Math.floor((FIRST_CHART_MONTH - 1 + index) / 12),
    month: ((FIRST_CHART_MONTH - 1 + index) % 12) + 1,
    orderCount: index,
  })),
};
const monthly: MonthlyData = {
  itemCount: 28,
  orderCount: 14,
  unpaidOrderCount: 5,
  paidAmount: SEVEN_DIGITS,
  unpaidAmount: SEVEN_DIGITS,
  shopBreakdown: [],
  costBreakdown: {
    items: SEVEN_DIGITS,
    shipping: 0,
    taxes: 0,
    duties: 0,
    tariffs: 0,
    miscFees: 0,
  },
  orders: [],
  columnTotals,
};

const items: ItemDatabaseItem[] = Array.from({ length: 24 }, (_, index) => ({
  itemId: `item-${index}`,
  externalId: 100 + index,
  title: `${ITEM_TITLE} #${index}`,
  image: null,
  category: "Prepainted",
  latestRelease: null,
  collectionCount: 1,
  onOrderCount: 0,
  wishlisted: true,
}));
const command: SearchCommandData = {
  itemResults: items.slice(0, 3),
  characterResults: Array.from({ length: 3 }, (_, index) => ({
    entryId: `entry-${index}`,
    name: `Frieren ${index}`,
    ownedCount: index,
  })),
  orderResults: [],
  listResults: [{ listId: "list-1", listTitle: LONG_LIST_TITLE }],
};

const lists = Array.from({ length: 6 }, (_, index) => ({
  id: `list-${index}`,
  title: index % 2 === 0 ? `${LONG_LIST_TITLE} ${index}` : `Miku ${index}`,
}));

const orderDraft: NewOrder = {
  title: "Order 1",
  shop: "AmiAmi",
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "EMS",
  status: "Ordered",
  paid: false,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};

const calendarOrders: CalendarOrdersResponse = {
  view: "orders",
  month: 12,
  year: 2026,
  orders: [
    {
      orderId: "order-1",
      title: "Saya and Kurisu",
      shop: "HobbyLink Japan",
      status: "Shipped",
      paid: false,
      releaseDate: { start: "2026-12-10", precision: "day" },
      total: 40_100,
      itemCount: 3,
      images: [],
    },
  ],
};

const calendarItems: CalendarItemsResponse = {
  view: "items",
  month: 12,
  year: 2026,
  items: items.slice(0, 2).map(({ itemId, externalId, title }, index) => ({
    releaseId: `release-${index}`,
    itemId,
    itemExternalId: externalId,
    title,
    image: null,
    category: "Prepainted",
    price: null,
    priceCurrency: null,
    releaseDate: { start: `2026-12-1${index}`, precision: "day" },
  })),
};

const usedAt = "2026-11-29T00:00:00.000Z";
const vocabulary: VocabularyResponse = {
  shops: ["AmiAmi", "Solaris Japan", "Mandarake", "HobbyLink Japan", "Good Smile", "Suruga-ya"].map(
    (value, index) => ({
      value,
      uses: 2 * (12 - index),
      ownedUses: 12 - index,
      orderUses: 12 - index,
      lastUsedAt: usedAt,
    }),
  ),
  unassignedShop: { ownedUses: 0, orderUses: 2 },
  tags: ["Grail", "Gift"].map((value, index) => ({
    value,
    uses: 4 - index,
    ownedUses: 4 - index,
    lastUsedAt: usedAt,
  })),
  scales: [{ value: "1/7", ownedUses: 22 }],
};

const ANSWERS = {
  "/api/version": { buildId: "dev" },
  "/api/dashboard": dashboard,
  "/api/dashboard/monthly": monthly,
  "/api/dashboard/release-calendar": { releaseCalendar: { releases: [] } },
  "/api/calendar/months": [
    { year: 2026, month: 12, count: 2, images: [1, 2, 3, 4].map((n) => `/pictures/${n}.jpg`) },
  ],
  "/api/calendar/money": { orderCount: 14, orderTotal: SEVEN_DIGITS, unpaidCosts: SEVEN_DIGITS },
  "/api/lists": {
    items: lists.map((list) => ({ ...list, description: "", images: [] })),
    totalCount: lists.length,
    limit: 25,
    offset: 0,
  },
  "/api/lists/list-1": { id: "list-1", title: "Miku 2", description: DESCRIPTION },
  "/api/lists/list-1/members": {
    items: items.slice(0, 6).map(({ itemId, externalId, title }) => ({
      id: `member-${itemId}`,
      type: "item",
      targetId: itemId,
      title,
      image: null,
      itemExternalId: externalId,
    })),
    totalCount: 6,
    limit: 25,
    offset: 0,
  },
  "/api/lists/targets/options": { lists: lists.map((list) => ({ ...list, memberCount: 0 })) },
  "/api/orders/merge-draft": orderDraft,
  "/api/orders/new-order-draft": orderDraft,
  "/api/analytics/artists": {
    analytics: {
      totalCount: 1,
      kpis: { uniqueCount: 1, totalItemCount: 56, totalSpent: 100, averageSpent: 100 },
      rows: [{ id: "entry-1", name: "Alter", itemCount: 8, totalSpent: SEVEN_DIGITS }],
    },
  },
  "/api/search/items": { items, totalCount: 85 },
  "/api/search/entries/suggested": {
    entries: [{ id: "entry-1", name: "Frieren", category: "Characters", uses: 8 }],
  },
  "/api/vocabulary": vocabulary,
  "/api/search/command": { searchData: command },
};

const answers = new Map(Object.entries(ANSWERS));

export async function answer(url: URL): Promise<Response> {
  if (url.pathname === "/api/calendar") {
    if (url.searchParams.get("view") === "orders") return Response.json(calendarOrders);
    const isDecember = url.searchParams.get("month") === "12";
    return Response.json(isDecember ? calendarItems : { ...calendarItems, items: [] });
  }
  const known = answers.get(url.pathname);
  if (known !== undefined) return Response.json(known);
  const listed = answerList(url);
  if (!/^\/api\/(?:orders|collection)\/ids$/u.test(url.pathname)) return listed;
  return Response.json({
    ...(await listed.json()),
    activeOrders: 27,
    totalSpent: SEVEN_DIGITS,
    unpaidCosts: SEVEN_DIGITS,
    totalValue: SEVEN_DIGITS,
    paidItemCount: 1,
  });
}
