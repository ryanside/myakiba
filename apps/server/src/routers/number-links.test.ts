import { beforeAll, expect, test } from "bun:test";
import { Elysia } from "elysia";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";
import "../../test/session";
import { readAs } from "../../test/read-as";

const { collection, entry, entry_to_item, item, order } = figureSchema;

const db = await createTestDatabase();
const { default: dashboardRouter } = await import("./dashboard/index");
const { default: ordersRouter } = await import("./orders/index");
const { default: expensesRouter } = await import("./expenses/index");
const { default: collectionRouter } = await import("./collection/index");
const { default: itemRouter } = await import("./item/index");
const app = new Elysia({ prefix: "/api" })
  .use(dashboardRouter)
  .use(ordersRouter)
  .use(expensesRouter)
  .use(collectionRouter)
  .use(itemRouter);

const collector = "user-collector";
const neighbor = "user-neighbor";
const spender = "user-spender";

const read = <Body>(path: string, user = collector) => readAs<Body>(app, user, `/${path}`);

type OrdersPage = {
  readonly totalCount: number;
  readonly totalSpent: number;
  readonly activeOrders: number;
  readonly unpaidCosts: number;
  readonly ids: readonly string[];
};
type CollectionPage = {
  readonly totalCount: number;
  readonly totalValue: number;
  readonly ids: readonly string[];
};
type Headline = {
  readonly headline: {
    readonly spend: number;
    readonly undatedSpend: { readonly orders: number; readonly items: number };
  };
};

const ordersPage = (query: string, user?: string) => read<OrdersPage>(`orders/ids?${query}`, user);
const collectionPage = (query: string, user?: string) =>
  read<CollectionPage>(`collection/ids?${query}`, user);

beforeAll(async () => {
  await db.insert(authSchema.user).values(
    [collector, neighbor, spender].map((id) => ({
      id,
      name: id,
      email: `${id}@example.com`,
      username: id,
    })),
  );
  await db.insert(item).values([
    ...["miku", "rin", "len", "luka"].map((id, index) => ({
      id,
      ownerId: collector,
      externalId: 100 + index,
      title: id,
      category: "Prepainted" as const,
    })),
    { id: "their-miku", ownerId: neighbor, externalId: 100, title: "Miku", category: "Prepainted" },
    { id: "spent-miku", ownerId: spender, externalId: 100, title: "Miku", category: "Prepainted" },
  ]);
  await db.insert(entry).values(
    ["vocaloid", "miku-character", "rin-character", "luka-character"].map((id, index) => ({
      id,
      ownerId: collector,
      externalId: 500 + index,
      category: "Characters",
      name: id,
    })),
  );
  await db.insert(entry_to_item).values(
    [
      ["vocaloid", "miku"],
      ["vocaloid", "rin"],
      ["vocaloid", "luka"],
      ["miku-character", "miku"],
      ["rin-character", "rin"],
      ["luka-character", "luka"],
    ].map(([entryId = "", itemId = ""]) => ({ ownerId: collector, entryId, itemId })),
  );
  const mine = { userId: collector, shop: "AmiAmi" } as const;
  await db.insert(order).values([
    {
      ...mine,
      id: "june-paid",
      title: "June paid",
      status: "Ordered",
      paid: true,
      releaseDate: "2026-06-01",
      shippingFee: 100,
    },
    {
      ...mine,
      id: "june-unpaid",
      title: "June unpaid",
      status: "Shipped",
      paid: false,
      releaseDate: "2026-06-30",
      taxes: 20,
    },
    {
      ...mine,
      id: "july-unpaid-owned",
      title: "July unpaid",
      status: "Owned",
      paid: false,
      releaseDate: "2026-07-01",
      duties: 3,
    },
    { ...mine, id: "undated-paid", title: "No date", status: "Owned", paid: true, tariffs: 4000 },
    {
      ...mine,
      id: "undated-paid-hlj",
      title: "No date",
      shop: "HLJ",
      status: "Ordered",
      paid: true,
      miscFees: 7000,
    },
    { ...mine, id: "undated-unpaid", title: "No date", status: "Ordered", paid: false },
    {
      id: "their-undated",
      userId: neighbor,
      title: "Theirs",
      status: "Ordered",
      paid: true,
      taxes: 9,
    },
  ]);
  await db.insert(collection).values([
    {
      ...mine,
      id: "june-item",
      itemId: "rin",
      orderId: "june-paid",
      status: "Ordered",
      price: 1000,
    },
    {
      ...mine,
      id: "june-unpaid-item",
      itemId: "rin",
      orderId: "june-unpaid",
      status: "Shipped",
      price: 2000,
    },
    { ...mine, id: "undated-order-item", itemId: "len", orderId: "undated-paid", price: 500 },
    {
      ...mine,
      id: "undated-free-item",
      itemId: "len",
      orderId: "undated-paid",
      status: "Ordered",
      price: 0,
    },
    { ...mine, id: "loose-dated", itemId: "miku", price: 60, collectionDate: "2026-06-02" },
    { ...mine, id: "loose-undated", itemId: "miku", price: 70 },
    { ...mine, id: "loose-undated-hlj", itemId: "len", shop: "HLJ", price: 80 },
    { id: "their-loose", userId: neighbor, itemId: "their-miku", price: 5 },
  ]);

  const shops = ["", "Foo, Inc.", "Foo", "Unassigned"];
  await db.insert(order).values(
    shops.map((shop) => ({
      id: `order-of-${shop}`,
      userId: spender,
      title: "Paid",
      shop,
      status: "Owned" as const,
      paid: true,
      paymentDate: "2026-03-01",
      shippingFee: 100,
    })),
  );
  await db
    .insert(order)
    .values(
      shops.map((shop) => ({ id: `unpaid-of-${shop}`, userId: spender, title: "Unpaid", shop })),
    );
  await db.insert(order).values({
    id: "unpaid-order",
    userId: spender,
    title: "Unpaid",
    shop: "HLJ",
    orderDate: "2026-03-05",
  });
  await db.insert(collection).values(
    shops.flatMap((shop) => {
      const owned = { userId: spender, itemId: "spent-miku", shop, price: 10 };
      return [
        {
          ...owned,
          id: `item-of-${shop}`,
          orderId: `order-of-${shop}`,
          paymentDate: "2026-04-15",
        },
        { ...owned, id: `loose-of-${shop}`, collectionDate: "2026-04-01" },
      ];
    }),
  );
  await db.insert(collection).values({
    id: "unpaid-item",
    userId: spender,
    itemId: "spent-miku",
    orderId: "unpaid-order",
    shop: "HLJ",
    price: 1000,
  });
});

test.each(["", "Foo, Inc.", "Foo", "Unassigned"])(
  "View all in the Expenses row of Shop '%s' lists the records the row counts",
  async (shop) => {
    type Shops = {
      readonly items: readonly {
        readonly shop: string;
        readonly itemCount?: number;
        readonly orderCount?: number;
      }[];
    };
    const row = async (scope: string) => {
      const { items } = await read<Shops>(`expenses/shops?scope=${scope}`, spender);
      return items.find((found) => found.shop === shop);
    };
    const linked = `shop=${encodeURIComponent(shop)}`;
    const { ids: orderIds } = await ordersPage(`${linked}&paid=true`, spender);
    const { ids: itemIds } = await collectionPage(linked, spender);

    expect(await row("collection")).toMatchObject({ itemCount: 2 });
    expect(itemIds.toSorted()).toEqual([`item-of-${shop}`, `loose-of-${shop}`]);
    expect(await row("orders")).toMatchObject({ orderCount: 1 });
    expect(await row("shipping")).toMatchObject({ orderCount: 1 });
    expect(orderIds).toEqual([`order-of-${shop}`]);
  },
);

test("the Orders page lists every Order that holds an item the Expenses Order Items count counts", async () => {
  type ExpensesOrders = { readonly kpis: { readonly orderItemCount: number } };
  const { kpis } = await read<ExpensesOrders>("expenses/orders");
  const orders = await ordersPage("paidItemsMin=1");

  expect(kpis.orderItemCount).toBe(3);
  expect(orders.ids.toSorted()).toEqual(["june-paid", "undated-paid"]);
});

test("each linked number on the Dashboard's Overview tab is the number its page shows", async () => {
  type Overview = {
    readonly collectionStats: { readonly totalItems: number; readonly totalSpent: number };
    readonly ordersSummary: Readonly<Record<string, number>>;
    readonly unpaidOrderCount: number;
    readonly unpaidCosts: number;
  };
  const { collectionStats, ordersSummary, unpaidOrderCount, unpaidCosts } =
    await read<Overview>("dashboard");
  const { totalActiveOrderCount, ...fees } = ordersSummary;
  const totalSpent =
    collectionStats.totalSpent + Object.values(fees).reduce((sum, fee) => sum + fee, 0);
  const everyItem = await collectionPage("");
  const active = await ordersPage("status=Ordered,Shipped");
  const unpaid = await ordersPage("paid=false");
  const { headline } = await read<Headline>("expenses/collection");

  expect({
    items: collectionStats.totalItems,
    totalSpent,
    active: totalActiveOrderCount,
    unpaid: [unpaidOrderCount, unpaidCosts],
  }).toEqual({ items: 4, totalSpent: 12_810, active: 4, unpaid: [3, 2023] });
  expect({
    items: everyItem.totalCount,
    totalSpent: headline.spend,
    active: active.totalCount,
    unpaid: [unpaid.totalCount, unpaid.unpaidCosts],
  }).toEqual({ items: 4, totalSpent: 12_810, active: 4, unpaid: [3, 2023] });
});

test("each linked number on the Dashboard's Monthly tab is the number its page shows", async () => {
  type Monthly = {
    readonly orderCount: number;
    readonly unpaidOrderCount: number;
    readonly paidAmount: number;
    readonly unpaidAmount: number;
  };
  const june = "releaseDateStart=2026-06-01&releaseDateEnd=2026-06-30";
  const monthly = await read<Monthly>("dashboard/monthly?month=6&year=2026");
  const every = await ordersPage(june);
  const paid = await ordersPage(`${june}&paid=true`);
  const unpaid = await ordersPage(`${june}&paid=false`);

  expect(monthly).toMatchObject({
    orderCount: 2,
    unpaidOrderCount: 1,
    paidAmount: 1100,
    unpaidAmount: 2020,
  });
  expect({
    orderCount: every.totalCount,
    unpaidOrderCount: unpaid.totalCount,
    paidAmount: paid.totalSpent,
    unpaidAmount: unpaid.unpaidCosts,
  }).toEqual({ orderCount: 2, unpaidOrderCount: 1, paidAmount: 1100, unpaidAmount: 2020 });
});

test.each([
  {
    shop: "",
    spend: { orders: 11_500, items: 150 },
    orders: ["undated-paid", "undated-paid-hlj"],
    items: ["loose-undated", "loose-undated-hlj"],
  },
  {
    shop: "&shop=HLJ",
    spend: { orders: 7000, items: 80 },
    orders: ["undated-paid-hlj"],
    items: ["loose-undated-hlj"],
  },
])("Undated Spend$shop is the Spend of the Orders and items its links list", async (expected) => {
  const { headline } = await read<Headline>(
    `expenses/orders?dateStart=2026-01-01&dateEnd=2026-12-31${expected.shop}`,
  );
  const orders = await ordersPage(`paid=true&undated=true${expected.shop}`);
  const items = await collectionPage(`undated=true${expected.shop}`);

  expect(headline.undatedSpend).toEqual(expected.spend);
  expect({ orders: orders.totalSpent, items: items.totalValue }).toEqual(expected.spend);
  expect(orders.ids.toSorted()).toEqual([...expected.orders]);
  expect(items.ids.toSorted()).toEqual([...expected.items]);
});

test.each([
  { from: "2026-03-01", to: "2026-03-31", items: 5, spend: 40 },
  { from: "2026-04-01", to: "2026-04-30", items: 4, spend: 40 },
  { from: "2026-01-01", to: "2026-12-31", items: 9, spend: 80 },
])(
  "the Expenses Collection tab counts the items its links list from $from to $to",
  async ({ from, to, items, spend }) => {
    type Tab = {
      readonly summary: { readonly spend: number };
      readonly kpis: { readonly itemCount: number };
      readonly breakdown: readonly { readonly count: number; readonly spend: number }[];
    };
    const tab = await read<Tab>(`expenses/collection?dateStart=${from}&dateEnd=${to}`, spender);
    const linked = `expenseDateStart=${from}&expenseDateEnd=${to}`;
    const every = await collectionPage(linked, spender);
    const category = await collectionPage(`${linked}&category=Prepainted`, spender);

    expect([tab.kpis.itemCount, tab.summary.spend]).toEqual([items, spend]);
    expect(tab.breakdown).toMatchObject([{ count: items, spend }]);
    expect([every.totalCount, every.totalValue]).toEqual([items, spend]);
    expect([category.totalCount, category.totalValue]).toEqual([items, spend]);
  },
);

test("an Item Entry is in the Collection exactly when Collection lists an item filtered by it", async () => {
  type ItemPage = {
    readonly item: {
      readonly entries: readonly { readonly id: string; readonly inCollection: boolean }[];
    };
  };
  const entries = async (externalId: number) => {
    const { item: shown } = await read<ItemPage>(`item/${externalId}`);
    return Object.fromEntries(
      shown.entries.map(({ id, inCollection }) => [id, inCollection] as const),
    );
  };
  const listed = async (id: string) => {
    const { totalCount } = await collectionPage(`entries=${id}`);
    return totalCount;
  };

  expect({ miku: await entries(100), rin: await entries(101), luka: await entries(103) }).toEqual({
    miku: { vocaloid: true, "miku-character": true },
    rin: { vocaloid: true, "rin-character": false },
    luka: { vocaloid: true, "luka-character": false },
  });
  expect({
    vocaloid: await listed("vocaloid"),
    miku: await listed("miku-character"),
    rin: await listed("rin-character"),
    luka: await listed("luka-character"),
  }).toEqual({ vocaloid: 2, miku: 2, rin: 0, luka: 0 });
});
