import { beforeAll, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";

const { collection, item, order } = figureSchema;

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: {
      getSession: async ({ headers }: { headers: Headers }) => {
        const id = headers.get("x-test-user");
        return id ? { user: { id }, session: { id: `session-${id}` } } : null;
      },
    },
  },
}));

const db = await createTestDatabase();
const { default: expensesRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(expensesRouter);

const collector = "user-collector";
const PRESETS = {
  lastYear: "dateStart=2025-01-01&dateEnd=2025-12-31",
  thisYear: "dateStart=2026-01-01&dateEnd=2026-12-31",
  allTime: "",
} as const;

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: collector, name: "Ann", email: "a@example.com", username: "ann" });
  await db.insert(item).values(
    ["a", "b", "c", "d", "e"].map((id, index) => ({
      id,
      ownerId: collector,
      externalId: 300 + index,
      title: id,
      category: "Prepainted" as const,
    })),
  );
  await db.insert(order).values([
    {
      id: "paid-at-year-end",
      userId: collector,
      title: "Paid at year end",
      shop: "AmiAmi",
      status: "Owned",
      paid: true,
      paymentDate: "2025-12-29",
      shippingFee: 1500,
      taxes: 200,
    },
    {
      id: "paid-this-year",
      userId: collector,
      title: "Paid this year",
      shop: "HLJ",
      status: "Ordered",
      paid: true,
      paymentDate: "2026-02-10",
      shippingFee: 0,
    },
    {
      id: "unpaid",
      userId: collector,
      title: "Not paid",
      shop: "HLJ",
      status: "Ordered",
      paid: false,
      orderDate: "2026-03-01",
      shippingFee: 900,
    },
  ]);
  await db.insert(collection).values([
    {
      id: "collected-next-year",
      userId: collector,
      itemId: "a",
      orderId: "paid-at-year-end",
      collectionDate: "2026-01-04",
      price: 30_000,
    },
    {
      id: "preorder",
      userId: collector,
      itemId: "b",
      orderId: "paid-this-year",
      status: "Ordered",
      price: 22_000,
    },
    {
      id: "not-paid-for",
      userId: collector,
      itemId: "c",
      orderId: "unpaid",
      status: "Ordered",
      price: 7000,
    },
    {
      id: "outside-last-year",
      userId: collector,
      itemId: "d",
      paymentDate: "2025-06-01",
      price: 4000,
    },
    {
      id: "outside-this-year",
      userId: collector,
      itemId: "e",
      paymentDate: "2026-05-01",
      price: 2500,
    },
  ]);
});

type Tab = "collection" | "orders" | "shipping";
type Body = {
  readonly headline: { readonly spend: number };
  readonly breakdown: readonly { readonly key?: string; readonly value?: number }[];
  readonly summary: { readonly spend: number };
  readonly months: readonly { readonly month: string; readonly spend: number }[];
};

const read = async (tab: Tab, query: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/expenses/${tab}?${query}`, {
      headers: { "x-test-user": collector },
    }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as Body;
};

const tabs = async (query: string) => ({
  collection: await read("collection", query),
  orders: await read("orders", query),
  shipping: await read("shipping", query),
});

describe("one Spend headline across a year boundary", () => {
  test("each preset's headline is each Paid Order's total plus each item outside an Order, on the day it counts", async () => {
    const lastYear = 30_000 + 1500 + 200 + 4000;
    const thisYear = 22_000 + 2500;
    const spendOf = async (query: string) => {
      const { headline } = await read("orders", query);
      return headline.spend;
    };
    expect({
      lastYear: await spendOf(PRESETS.lastYear),
      thisYear: await spendOf(PRESETS.thisYear),
      allTime: await spendOf(PRESETS.allTime),
    }).toEqual({ lastYear, thisYear, allTime: lastYear + thisYear });
  });

  test("every tab shows the same headline, and Orders plus the items outside an Order make it", async () => {
    const outside = { lastYear: 4000, thisYear: 2500, allTime: 6500 };
    for (const [preset, query] of Object.entries(PRESETS)) {
      const { collection: collectionTab, orders, shipping } = await tabs(query);
      expect(collectionTab.headline).toEqual(orders.headline);
      expect(shipping.headline).toEqual(orders.headline);
      expect(orders.summary.spend + outside[preset as keyof typeof outside]).toBe(
        orders.headline.spend,
      );
      expect(shipping.summary.spend).toBeLessThanOrEqual(orders.summary.spend);
    }
  });

  test("an Order Item counts in its Order's year, so Collection, Fee Spend and paid Order Items not yet Owned make the headline", async () => {
    const paidNotOwned = { lastYear: 0, thisYear: 22_000, allTime: 22_000 };
    for (const [preset, query] of Object.entries(PRESETS)) {
      const { collection: collectionTab, orders } = await tabs(query);
      const feeSpend = orders.breakdown
        .filter((row) => row.key !== "orderItems")
        .reduce((total, row) => total + (row.value ?? 0), 0);
      expect(
        collectionTab.summary.spend + feeSpend + paidNotOwned[preset as keyof typeof paidNotOwned],
      ).toBe(orders.headline.spend);
    }
  });

  test("a tab's monthly bars add up to its own figure, with every month of the range", async () => {
    for (const query of Object.values(PRESETS)) {
      for (const body of Object.values(await tabs(query))) {
        expect(body.months.reduce((total, month) => total + month.spend, 0)).toBe(
          body.summary.spend,
        );
      }
    }
    const thisYear = await read("orders", PRESETS.thisYear);
    expect(thisYear.months.map((month) => month.month)).toHaveLength(12);
    expect(thisYear.months.find((month) => month.month === "2026-02")?.spend).toBe(22_000);
  });
});
