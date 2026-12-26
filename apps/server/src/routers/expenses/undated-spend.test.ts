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
const RANGE = "dateStart=2024-01-01&dateEnd=2024-12-31";

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: collector, name: "Ann", email: "a@example.com", username: "ann" });
  await db.insert(item).values(
    ["a", "b", "c", "d", "e", "f", "g"].map((id, index) => ({
      id,
      ownerId: collector,
      externalId: 200 + index,
      title: id,
      category: "Prepainted" as const,
    })),
  );
  await db.insert(order).values([
    {
      id: "dated-paid",
      userId: collector,
      title: "Dated",
      shop: "AmiAmi",
      status: "Owned",
      paid: true,
      paymentDate: "2024-03-05",
      shippingFee: 300,
    },
    {
      id: "undated-paid",
      userId: collector,
      title: "No dates",
      shop: "HLJ",
      status: "Owned",
      paid: true,
      shippingFee: 400,
      taxes: 100,
    },
    {
      id: "undated-unpaid",
      userId: collector,
      title: "Not paid",
      shop: "HLJ",
      status: "Owned",
      paid: false,
      shippingFee: 900,
    },
    {
      id: "release-dated-paid",
      userId: collector,
      title: "Release date only",
      shop: "HLJ",
      status: "Ordered",
      paid: true,
      releaseDate: "2030-01-01",
      shippingFee: 50,
    },
  ]);
  await db.insert(collection).values([
    { id: "c-dated", userId: collector, itemId: "a", orderId: "dated-paid", price: 1000 },
    {
      id: "c-undated-owned",
      userId: collector,
      itemId: "b",
      orderId: "undated-paid",
      shop: "HLJ",
      price: 2000,
    },
    {
      id: "c-undated-ordered",
      userId: collector,
      itemId: "c",
      orderId: "undated-paid",
      status: "Ordered",
      price: 500,
    },
    {
      id: "c-unpaid",
      userId: collector,
      itemId: "d",
      orderId: "undated-unpaid",
      shop: "HLJ",
      price: 7000,
    },
    { id: "c-standalone-undated", userId: collector, itemId: "e", shop: "Mandarake", price: 800 },
    {
      id: "c-standalone-dated",
      userId: collector,
      itemId: "f",
      shop: "Mandarake",
      paymentDate: "2024-03-01",
      price: 600,
    },
    {
      id: "c-release-dated",
      userId: collector,
      itemId: "g",
      orderId: "release-dated-paid",
      status: "Ordered",
      price: 70,
    },
  ]);
});

type UndatedSpend = { readonly orders: number; readonly items: number };
type Headline = {
  readonly headline: { readonly spend: number; readonly undatedSpend: UndatedSpend };
};
type Tab = "collection" | "orders" | "shipping";

const headline = async (tab: Tab, query: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/expenses/${tab}?${query}`, {
      headers: { "x-test-user": collector },
    }),
  );
  expect(response.status).toBe(200);
  const body = (await response.json()) as Headline;
  return body.headline;
};

const undated = async (query: string) => {
  const { undatedSpend } = await headline("orders", query);
  return undatedSpend;
};

test("the Shop choices hold no Shop too when a record has none", async () => {
  const response = await app.handle(
    new Request("http://localhost/api/expenses/filter-options", {
      headers: { "x-test-user": collector },
    }),
  );
  expect(await response.json()).toEqual({ shopOptions: ["", "AmiAmi", "HLJ", "Mandarake"] });
});

describe("paid Spend with no date under a date range", () => {
  test("the headline answers the paid Spend the range leaves out for having no date, the same on every tab", async () => {
    const inRange = { spend: 1300 + 600, undatedSpend: { orders: 3000, items: 800 } };
    expect({
      collection: await headline("collection", RANGE),
      orders: await headline("orders", RANGE),
      shipping: await headline("shipping", RANGE),
    }).toEqual({ collection: inRange, orders: inRange, shipping: inRange });
  });

  test("all time holds the range's Spend, the undated Spend and the Spend dated outside the range", async () => {
    expect(await headline("collection", "")).toEqual({
      spend: 1900 + 3800 + 120,
      undatedSpend: { orders: 0, items: 0 },
    });
  });

  test("one bound alone is a range", async () => {
    expect(await undated("dateStart=2024-01-01")).toEqual({ orders: 3000, items: 800 });
    expect(await undated("dateEnd=2024-12-31")).toEqual({ orders: 3000, items: 800 });
  });

  test("a Shop filter narrows it as it narrows the Spend", async () => {
    expect({
      hlj: await undated(`${RANGE}&shop=HLJ`),
      mandarake: await undated(`${RANGE}&shop=Mandarake`),
    }).toEqual({
      hlj: { orders: 3000, items: 0 },
      mandarake: { orders: 0, items: 800 },
    });
  });
});
