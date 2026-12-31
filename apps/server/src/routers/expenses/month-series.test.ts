import { beforeAll, expect, test } from "bun:test";
import { Elysia } from "elysia";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";
import "../../../test/session";

const db = await createTestDatabase();
const { default: expensesRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(expensesRouter);

const ANN = "ann";
const MISTYPED = "mistyped";
const TABS = ["collection", "orders", "shipping"] as const;

const paidIn = (userId: string, id: string, paymentDate: string) => ({
  item: { id, ownerId: userId, externalId: Number(paymentDate.slice(0, 4)), title: id },
  order: {
    id,
    userId,
    title: id,
    shop: "AmiAmi",
    status: "Owned" as const,
    paid: true,
    paymentDate,
    shippingFee: 300,
  },
  collection: { id, userId, itemId: id, orderId: id, shop: "AmiAmi", price: 1000 },
});

beforeAll(async () => {
  await db.insert(authSchema.user).values(
    [ANN, MISTYPED].map((id) => ({
      id,
      name: id,
      email: `${id}@example.com`,
      username: id,
    })),
  );
  const rows = [
    paidIn(ANN, "a-2024", "2024-03-05"),
    paidIn(MISTYPED, "m-1804", "1804-05-02"),
    paidIn(MISTYPED, "m-2024", "2024-03-05"),
  ];
  await db.insert(item).values(rows.map((row) => row.item));
  await db.insert(order).values(rows.map((row) => row.order));
  await db.insert(collection).values(rows.map((row) => row.collection));
});

type MonthSpend = { readonly month: string; readonly spend: number };

const monthsOf = async (userId: string, tab: (typeof TABS)[number], query = "") => {
  const response = await app.handle(
    new Request(`http://localhost/api/expenses/${tab}?${query}`, {
      headers: { "x-test-user": userId },
    }),
  );
  expect(response.status).toBe(200);
  const { months } = (await response.json()) as { readonly months: MonthSpend[] };
  return months;
};

test.each(TABS)("%s answers every month of the widest range a date picker offers", async (tab) => {
  const months = await monthsOf(ANN, tab, "dateStart=1926-01-01&dateEnd=2036-12-31");

  expect(months.length).toBe(111 * 12);
  expect(months.at(0)).toEqual({ month: "1926-01", spend: 0 });
  expect(months.at(-1)).toEqual({ month: "2036-12", spend: 0 });
  expect(months.filter(({ spend }) => spend > 0).map(({ month }) => month)).toEqual(["2024-03"]);
});

test.each(TABS)("%s answers only the months with Spend for a longer range", async (tab) => {
  const months = await monthsOf(ANN, tab, "dateStart=1800-01-01&dateEnd=2036-12-31");

  expect(months.map(({ month }) => month)).toEqual(["2024-03"]);
});

test.each(TABS)("%s keeps the Spend of a mistyped year without filling up to it", async (tab) => {
  const months = await monthsOf(MISTYPED, tab);

  expect(months.map(({ month }) => month)).toEqual(["1804-05", "2024-03"]);
  expect(months.every(({ spend }) => spend > 0)).toBe(true);
});
