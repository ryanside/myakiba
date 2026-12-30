import {
  ANALYTICS_SECTIONS,
  CATEGORIES,
  ENTRY_CATEGORIES,
  ORDER_STATUSES,
} from "@myakiba/contracts/shared/constants";
import type {
  ItemDatabaseSearchResponse,
  SearchCommandData,
  SearchOrdersResponse,
  SuggestedEntriesResponse,
} from "@myakiba/contracts/search/schema";
import type {
  ExpenseShopsResponse,
  ShopExpansionResponse,
} from "@myakiba/contracts/expenses/schema";
import type { ItemReleasesResponse } from "@myakiba/contracts/item/schema";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { Order } from "@myakiba/contracts/orders/types";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import type {
  AnalyticsOverviewResponse,
  AnalyticsSectionData,
  AnalyticsSectionItemsData,
  AnalyticsSectionRelationshipsData,
} from "@/queries/analytics";
import type { CalendarOrder, CalendarResponse, WishlistRelease } from "@/queries/calendar";
import type {
  DashboardKanbanOrder,
  DashboardResponse,
  MonthlyData,
  ReleaseCalendarData,
} from "@/queries/dashboard";
import type {
  ExpensesCollectionResponse,
  ExpensesOrdersResponse,
  ExpensesShippingResponse,
} from "@/queries/expenses";
import { answer as answerSmallScreens } from "../small-screens/backend";

export const TODAY = "2026-06-15T12:00:00Z";

const LONG_TITLE =
  "Frieren: Beyond Journey's End - Frieren - Beautiful Moonlight Anniversary Dress Another Color Edition - 1/7 (Alter)";
const titleOf = (index: number) => (index % 3 === 1 ? LONG_TITLE : `Hatsune Miku ${index}`);
const pictureOf = (index: number) => `/pictures/${index}.svg`;
const times = <Row>(count: number, row: (index: number) => Row): Row[] =>
  Array.from({ length: count }, (_, index) => row(index));

const release = { start: "2026-06-12", precision: "day" } as const;
const category = (index: number) => CATEGORIES[index % CATEGORIES.length] ?? null;
const MONEY = 124_651_500;

const cards: DashboardKanbanOrder[] = ORDER_STATUSES.flatMap((status) =>
  times(4, (index) => ({
    orderId: `${status}-${index}`,
    title: titleOf(index),
    shop: "Good Smile Company Official Online Shop",
    status,
    paid: index % 2 === 0,
    releaseDate: { start: index === 1 ? "2024-05-01" : "2026-07-01", precision: "month" },
    orderDate: "2026-01-05",
    paymentDate: null,
    shippingDate: null,
    collectionDate: null,
    itemImages: times(index, pictureOf),
    total: MONEY,
    shippingFee: 1200,
    taxes: 0,
    duties: 0,
    tariffs: 0,
    miscFees: 0,
  })),
);
const board = { orders: cards, columnTotals: { Ordered: 4, Shipped: 4, Owned: 4 } };

const dashboard: DashboardResponse = {
  ...board,
  collectionStats: { totalItems: 56, totalSpent: MONEY },
  categoriesOwned: times(5, (index) => ({
    name: CATEGORIES[index] ?? "Misc",
    count: 22 - index * 4,
    totalValue: MONEY / (index + 1),
  })),
  ordered: { lastMonth: 2, withNoReleaseDate: 1 },
  ownedSince: "2025-11-29",
  ordersSummary: {
    totalActiveOrderCount: 27,
    totalShippingAllTime: 1200,
    totalTaxesAllTime: 0,
    totalDutiesAllTime: 0,
    totalTariffsAllTime: 0,
    totalMiscFeesAllTime: 0,
  },
  unpaidOrderCount: 19,
  unpaidCosts: MONEY,
  monthlyOrders: times(12, (index) => ({ year: 2026, month: index + 1, orderCount: index })),
};
const monthly: MonthlyData = {
  ...board,
  itemCount: 28,
  orderCount: 14,
  unpaidOrderCount: 5,
  paidAmount: MONEY,
  unpaidAmount: MONEY,
  shopBreakdown: times(4, (index) => ({
    shopName: `Shop ${index}`,
    orderCount: index + 1,
    totalAmount: 30_000 * (index + 1),
  })),
  costBreakdown: {
    items: 450_000,
    shipping: 90_000,
    taxes: 50_000,
    duties: 40_000,
    tariffs: 30_000,
    miscFees: 20_000,
  },
};

const figures = times(8, (index) => ({
  id: `item-${index}`,
  externalId: 100 + index,
  title: titleOf(index),
  image: pictureOf(index),
}));
const databaseItems: ItemDatabaseSearchResponse["items"] = times(12, (index) => ({
  itemId: `item-${index}`,
  externalId: 100 + index,
  title: titleOf(index),
  image: index % 4 === 3 ? null : pictureOf(index),
  category: category(index),
  latestRelease: { date: release, price: 2_000_000, priceCurrency: "JPY" },
  collectionCount: index % 2,
  onOrderCount: index % 3,
  wishlisted: index % 2 === 0,
}));

/** Five releases on one day, so a day of the month view has more than it can show. */
const wishlistReleases: WishlistRelease[] = times(9, (index) => ({
  releaseId: `release-${index}`,
  itemId: `item-${index}`,
  itemExternalId: 100 + index,
  title: titleOf(index),
  image: index % 4 === 3 ? null : pictureOf(index),
  category: category(index),
  price: 2_000_000,
  priceCurrency: "JPY",
  releaseDate:
    index < 6 ? release : { start: "2026-06-01", precision: index === 8 ? "year" : "month" },
}));
const calendarOrders: CalendarOrder[] = cards.map((card, index) => ({
  orderId: card.orderId,
  title: card.title,
  shop: card.shop,
  status: card.status,
  paid: card.paid,
  releaseDate: index < 7 ? release : { start: "2026-06-01", precision: "month" },
  itemCount: 2,
  total: card.total,
  images: card.itemImages,
}));
const calendar = { month: 6, year: 2026 } as const;
const calendarOf = (view: string | null): CalendarResponse =>
  view === "orders"
    ? { ...calendar, view: "orders", orders: calendarOrders }
    : { ...calendar, view: "items", items: wishlistReleases };

const releaseCalendar: ReleaseCalendarData = { releaseCalendar: { releases: wishlistReleases } };

const spenders = times(5, (index) => ({ itemCount: 9 - index, totalSpent: MONEY / (index + 1) }));
const named = spenders.map((spent, index) => ({
  entryId: `entry-${index}`,
  name: index === 1 ? "Good Smile Company Official Partner Studio" : `Entry ${index}`,
  ...spent,
}));
const shopsSpent = spenders.map((spent, index) => ({ shop: `Shop ${index}`, ...spent }));
const scalesSpent = spenders.map((spent, index) => ({ scale: `1/${index + 4}`, ...spent }));
const overview: AnalyticsOverviewResponse = {
  analytics: {
    entries: ENTRY_CATEGORIES.map((entry) => ({
      category: entry,
      uniqueOwned: 5,
      topByCount: named,
      topBySpend: named,
    })),
    shops: { uniqueOwned: 5, topByCount: shopsSpent, topBySpend: shopsSpent },
    scales: { uniqueOwned: 5, topByCount: scalesSpent, topBySpend: scalesSpent },
  },
};
const sectionData: AnalyticsSectionData = {
  totalCount: 30,
  kpis: { uniqueCount: 30, totalItemCount: 56, totalSpent: 1_246_500, averageSpent: 100_000 },
  rows: named.map(({ entryId, ...row }) => ({ id: entryId, ...row })),
};
const section = { analytics: sectionData };
const sectionItems: AnalyticsSectionItemsData = { items: figures, totalCount: 14 };
const relationshipsIn = (related: string | null): AnalyticsSectionRelationshipsData => ({
  section: ANALYTICS_SECTIONS.find((name) => name === related) ?? "companies",
  totalCount: 9,
  items: named.map(({ entryId, name, itemCount }) => ({
    id: entryId,
    name,
    itemCount,
    previewItems: figures.slice(0, 5),
  })),
});

const spending = {
  headline: { spend: MONEY, undatedSpend: { orders: 1200, items: 4500 } },
  summary: { spend: MONEY },
  months: times(12, (index) => ({
    month: `2026-${String(index + 1).padStart(2, "0")}`,
    spend: 40_000 * (index % 5),
  })),
};
const share = (index: number) => [40, 25, 15, 10, 6, 4][index] ?? 0;
const collectionSpend: ExpensesCollectionResponse = {
  ...spending,
  kpis: { itemCount: 56, averageItemCost: 100_000, shopCount: 5 },
  breakdown: times(6, (index) => ({
    category: CATEGORIES[index] ?? "Misc",
    count: 6 - index,
    spend: share(index) * 1000,
    percentage: share(index),
  })),
};
const orderSpend: ExpensesOrdersResponse = {
  ...spending,
  kpis: { paidOrderCount: 9, orderItemCount: 30, unpaidOrderCount: 5, unpaidCosts: MONEY },
  breakdown: (
    [
      ["orderItems", "Items"],
      ["shipping", "Shipping"],
      ["taxes", "Taxes"],
      ["duties", "Duties"],
      ["tariffs", "Tariffs"],
      ["misc", "Misc"],
    ] as const
  ).map(([key, label], index) => ({
    key,
    label,
    value: share(index) * 1000,
    percentage: share(index),
  })),
};
const shippingSpend: ExpensesShippingResponse = {
  ...spending,
  kpis: { chargedOrderCount: 9, freeOrderCount: 3, averageShipping: 1200 },
  breakdown: (["EMS", "DHL", "SAL", "UPS"] as const).map((method, index) => ({
    method,
    orderCount: 5 - index,
    spend: share(index) * 1000,
    averageShipping: 1200,
    percentage: share(index),
  })),
};
const shopRowsIn = (scope: string | null): ExpenseShopsResponse => ({
  totalCount: 14,
  items: times(5, (index) => {
    const spent = { id: `shop-${index}`, shop: `Shop ${index}`, spend: 90_000, share: 0.2 };
    if (scope === "orders")
      return {
        ...spent,
        scope,
        orderCount: 4,
        averageOrder: 20_000,
        orderItemCount: 9,
        fees: 4500,
      };
    if (scope === "shipping") return { ...spent, scope, orderCount: 4, averageShipping: 1200 };
    return { ...spent, scope: "collection", itemCount: 9, averageItemCost: 10_000 };
  }),
});
const topOrders = times(3, (index) => ({
  orderId: `order-${index}`,
  title: titleOf(index),
  shop: "AmiAmi",
  expenseDate: release,
  images: times(index + 2, pictureOf),
  feeSpend: 1200,
  totalSpend: 90_000,
}));
const expansionIn = (scope: string | null): ShopExpansionResponse => {
  if (scope === "orders")
    return {
      scope,
      topOrders,
      feeBreakdown: { shipping: 1200, taxes: 100, duties: 100, tariffs: 100, miscFees: 100 },
    };
  if (scope === "shipping")
    return { scope, topOrders, methods: [{ method: "EMS", spend: 1200, orderCount: 3 }] };
  return {
    scope: "collection",
    items: figures.map(({ id, ...figure }) => ({
      ...figure,
      itemId: id,
      collectionId: `co-${id}`,
    })),
  };
};

const releases: ItemReleasesResponse["releases"] = times(2, (index) => ({
  id: `item-release-${index}`,
  itemId: "item-1",
  date: release,
  type: "Standard",
  price: 2_000_000,
  priceCurrency: "JPY",
  barcode: "4580416940000",
}));
const item = {
  item: {
    // Nobody knows how many lines a title takes before it loads, so this one takes one.
    ...figures[0],
    mfcTitle: "葬送のフリーレン",
    numbering: "12",
    category: "Prepainted",
    version: ["Another Color"],
    height: 240,
    width: 120,
    depth: 110,
    scale: "1/7",
    updatedAt: "2026-06-01T00:00:00.000Z",
    releases,
    entries: ["Artists", "Characters", "Companies", "Origins"].map((entry, index) => ({
      id: `entry-${index}`,
      category: entry,
      name: `Entry ${index}`,
      roles: index === 2 ? ["Manufacturer"] : [],
      sourceLabel: null,
      materialPercentage: null,
      inCollection: index % 2 === 0,
    })),
  },
  isWishlisted: true,
};
const ownItem = {
  collection: [
    {
      id: "co-1",
      itemId: "item-1",
      orderId: "order-1",
      status: "Shipped",
      count: 1,
      releaseId: "item-release-0",
      score: "8.5",
      price: 90_000,
      shop: "AmiAmi",
      orderDate: "2026-01-05",
      paymentDate: "2026-02-05",
      shippingDate: "2026-03-05",
      collectionDate: null,
      shippingMethod: "EMS",
      tags: ["grail"],
      condition: "New",
      notes: "",
    },
  ],
};

const SAVED_AT = "2026-01-05T00:00:00.000Z";
const statusOf = (index: number) => ORDER_STATUSES[index % ORDER_STATUSES.length] ?? "Ordered";
const orders: Order[] = times(24, (index) => ({
  orderId: `order-${index}`,
  title: index % 3 === 1 ? LONG_TITLE : `Order ${index}`,
  shop: ["AmiAmi", "Solaris", "HobbyLink Japan"][index % 3] ?? "",
  releaseDate: { start: "2026-06-01", precision: "month" },
  shippingMethod: "EMS",
  orderDate: "2026-01-05",
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  status: statusOf(index),
  paid: index % 2 === 0,
  total: MONEY + index,
  shippingFee: 1000,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
  itemCount: 24,
  images: times(index % 7, pictureOf),
  createdAt: SAVED_AT,
  updatedAt: SAVED_AT,
}));
const itemsOf = (orderId: string | null): CollectionItem[] =>
  times(24, (index) => ({
    id: `${orderId ?? "own"}-item-${index}`,
    orderId,
    orderTitle: orderId,
    itemId: `item-${index}`,
    itemExternalId: 100 + index,
    itemTitle: titleOf(index),
    itemImage: index % 4 === 3 ? null : pictureOf(index),
    itemCategory: "Prepainted",
    itemScale: "1/7",
    releaseId: null,
    releaseDate: null,
    releasePrice: null,
    releaseType: null,
    releaseCurrency: null,
    status: orderId === null ? "Owned" : statusOf(index),
    price: 4500 + index,
    count: 1,
    shop: "AmiAmi",
    orderDate: "2026-01-05",
    paymentDate: null,
    shippingDate: null,
    collectionDate: null,
    shippingMethod: "EMS",
    condition: "New",
    score: "8.5",
    tags: ["grail"],
    notes: "",
    createdAt: SAVED_AT,
    updatedAt: SAVED_AT,
  }));
const TOTALS = {
  activeOrders: 27,
  totalSpent: MONEY,
  unpaidCosts: MONEY,
  totalValue: MONEY,
  paidItemCount: 1,
  totalItemsThisMonth: 2,
};

type Listed<Row> = readonly { readonly id: string; readonly row: Row }[];
const listedOrders = orders.map((row) => ({ id: row.orderId, row }));
const listedItems = (orderId: string | null) =>
  itemsOf(orderId).map((row) => ({ id: row.id, row }));

function answerList<Row>(part: string, listed: Listed<Row>, search: URLSearchParams) {
  const rows = listed.map(({ row }) => row);
  if (part === "ids")
    return { ids: listed.map(({ id }) => id), head: rows, totalCount: rows.length, ...TOTALS };
  if (part !== "rows") return { items: rows, totalCount: rows.length };
  const asked = new Set(search.getAll("ids").flatMap((ids) => ids.split(",")));
  return listed.flatMap(({ id, row }) => (asked.has(id) ? [row] : []));
}

const lists = times(6, (index) => ({
  id: `list-${index}`,
  title: index % 2 === 0 ? `Things to sell before moving to the new apartment ${index}` : "Miku",
  description: index % 2 === 0 ? "Everything I still want to find at a fair price." : "",
  images: times(index % 5, pictureOf),
}));
const members = {
  items: figures.map(({ id, externalId, title, image }) => ({
    id: `member-${id}`,
    type: "item",
    targetId: id,
    title,
    image,
    itemExternalId: externalId,
  })),
  totalCount: figures.length,
  limit: 25,
  offset: 0,
};

const vocabulary: VocabularyResponse = {
  shops: ["AmiAmi", "Aitai Kuji", "Amazon", "Animate", "AliExpress", "Solaris Japan"].map(
    (value, index) => ({
      value,
      uses: 9 - index,
      ownedUses: 4,
      orderUses: 3,
      lastUsedAt: "2026-05-01T00:00:00.000Z",
    }),
  ),
  unassignedShop: { ownedUses: 2, orderUses: 1 },
  tags: ["grail", "artbook", "anniversary", "acrylic"].map((value) => ({
    value,
    uses: 3,
    ownedUses: 3,
    lastUsedAt: "2026-05-01T00:00:00.000Z",
  })),
  scales: ["1/7", "1/4"].map((value) => ({ value, ownedUses: 3 })),
};

const command: SearchCommandData = {
  itemResults: databaseItems.slice(0, 3),
  characterResults: times(3, (index) => ({
    entryId: `entry-${index}`,
    name: `Frieren ${index}`,
    ownedCount: index,
  })),
  orderResults: ORDER_STATUSES.map((status, index) => ({
    orderId: `order-${index}`,
    orderTitle: titleOf(index),
    itemImages: times(index, pictureOf),
    shop: "AmiAmi",
    status,
    paid: index === 0,
  })),
  listResults: lists.slice(0, 2).map(({ id, title }) => ({ listId: id, listTitle: title })),
};
const orderTitles: SearchOrdersResponse = {
  orderIdsAndTitles: times(4, (index) => ({
    id: `order-${index}`,
    title: titleOf(index),
    images: times(index, pictureOf),
  })),
};
const suggested: SuggestedEntriesResponse = {
  entries: named.map(({ entryId, name }) => ({ id: entryId, name, category: "Artists", uses: 3 })),
};

const trash = {
  totalCount: 3,
  items: (["order", "collectionItem", "list"] as const).map((kind, index) => ({
    id: `00000000-0000-4000-8000-00000000000${index}`,
    kind,
    title: titleOf(index),
    itemCount: kind === "order" ? 3 : null,
    deletedAt: "2026-06-10T00:00:00.000Z",
  })),
};

const wishlist = {
  items: databaseItems.map(({ itemId, externalId, title, image, latestRelease, ...rest }) => ({
    id: `wish-${itemId}`,
    itemId,
    itemExternalId: externalId,
    title,
    image,
    category: rest.category,
    latestRelease,
  })),
  totalCount: databaseItems.length,
  offset: 0,
};

type Answer = (search: URLSearchParams) => object;
const ANSWERS: readonly (readonly [path: RegExp, answer: Answer])[] = [
  [/^\/api\/dashboard$/u, () => dashboard],
  [/^\/api\/dashboard\/monthly$/u, () => monthly],
  [/^\/api\/dashboard\/release-calendar$/u, () => releaseCalendar],
  [/^\/api\/calendar$/u, (search) => calendarOf(search.get("view"))],
  [/^\/api\/calendar\/wishlist$/u, () => wishlistReleases],
  [/^\/api\/analytics$/u, () => overview],
  [/^\/api\/analytics\/[^/]+$/u, () => section],
  [/^\/api\/analytics\/[^/]+\/items$/u, () => sectionItems],
  [
    /^\/api\/analytics\/[^/]+\/relationships$/u,
    (search) => relationshipsIn(search.get("relatedSection")),
  ],
  [/^\/api\/expenses\/filter-options$/u, () => ({ shopOptions: ["AmiAmi", "Solaris Japan"] })],
  [/^\/api\/expenses\/collection$/u, () => collectionSpend],
  [/^\/api\/expenses\/orders$/u, () => orderSpend],
  [/^\/api\/expenses\/shipping$/u, () => shippingSpend],
  [/^\/api\/expenses\/shops$/u, (search) => shopRowsIn(search.get("scope"))],
  [/^\/api\/expenses\/shops\/.+\/expansion$/u, (search) => expansionIn(search.get("scope"))],
  [/^\/api\/item\/[^/]+$/u, () => item],
  [/^\/api\/item\/[^/]+\/collection$/u, () => ownItem],
  [/^\/api\/item\/[^/]+\/orders$/u, () => ({ orders: [{ id: "order-1", title: "Order 0001" }] })],
  [/^\/api\/item\/[^/]+\/releases$/u, () => ({ releases })],
  [/^\/api\/orders\/order-\d+$/u, () => orders[0] ?? {}],
  [/^\/api\/orders\/order-\d+\/item-releases$/u, () => []],
  [/^\/api\/lists$/u, () => ({ items: lists, totalCount: lists.length, limit: 25, offset: 0 })],
  [/^\/api\/lists\/list-\d+$/u, () => lists[0] ?? {}],
  [/^\/api\/lists\/list-\d+\/members$/u, () => members],
  [/^\/api\/wishlist$/u, () => wishlist],
  [/^\/api\/trash$/u, () => trash],
  [/^\/api\/settings\/account-type$/u, () => ({ hasCredentialAccount: true })],
  [/^\/api\/vocabulary$/u, () => vocabulary],
  [/^\/api\/search\/items$/u, () => ({ items: databaseItems, totalCount: 85 })],
  [/^\/api\/search\/command$/u, () => ({ searchData: command })],
  [/^\/api\/search\/orders$/u, () => orderTitles],
  [/^\/api\/search\/entries\/suggested$/u, () => suggested],
  [/^\/api\/search\/entries/u, () => suggested],
];

const picture = (index: number) =>
  new Response(
    `<svg xmlns="http://www.w3.org/2000/svg" width="80" height="${60 + ((index * 37) % 80)}"><rect width="80" height="140" fill="hsl(${(index * 47) % 360} 50% 50%)"/></svg>`,
    { headers: { "content-type": "image/svg+xml", "cache-control": "max-age=600" } },
  );

export async function answer(url: URL): Promise<Response> {
  const drawn = /^\/pictures\/(\d+)/u.exec(url.pathname);
  if (drawn) return picture(Number(drawn[1]));
  const [, resource, orderId = null, part] =
    /^\/api\/(orders|collection)(?:\/(order-\d+)\/items)?(?:\/(ids|rows))?$/u.exec(url.pathname) ??
    [];
  if (resource && (part || orderId)) {
    const isOrders = resource === "orders" && !orderId;
    return Response.json(
      isOrders
        ? answerList(part ?? "", listedOrders, url.searchParams)
        : answerList(part ?? "", listedItems(orderId), url.searchParams),
    );
  }
  const known = ANSWERS.find(([path]) => path.test(url.pathname))?.[1];
  if (known === undefined) return await answerSmallScreens(url);
  return Response.json(known(url.searchParams));
}
