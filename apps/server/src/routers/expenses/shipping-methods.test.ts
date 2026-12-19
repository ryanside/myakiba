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

const collector = "user-shipper";
const PRESETS = {
  lastYear: "dateStart=2025-01-01&dateEnd=2025-12-31",
  thisYear: "dateStart=2026-01-01&dateEnd=2026-12-31",
  allTime: "",
} as const;

const paidOrder = (
  id: string,
  shop: string,
  shippingMethod: "EMS" | "SAL" | "DHL" | "SURFACE",
  paymentDate: string,
  shippingFee: number,
) => ({
  id,
  userId: collector,
  title: id,
  shop,
  status: "Owned" as const,
  paid: true,
  paymentDate,
  shippingMethod,
  shippingFee,
});

beforeAll(async () => {
  await db
    .insert(authSchema.user)
    .values({ id: collector, name: "Sam", email: "s@example.com", username: "sam" });
  await db
    .insert(item)
    .values({ id: "figure", ownerId: collector, externalId: 700, title: "Figure" });
  await db.insert(order).values([
    paidOrder("ems-year-end", "AmiAmi", "EMS", "2025-12-30", 2000),
    paidOrder("ems-free", "HLJ", "EMS", "2026-01-03", 0),
    paidOrder("ems-amiami", "AmiAmi", "EMS", "2026-02-10", 3101),
    paidOrder("sal-amiami", "AmiAmi", "SAL", "2026-03-01", 1500),
    paidOrder("dhl-once", "HLJ", "DHL", "2026-04-01", 4250),
    paidOrder("surface-free", "AmiAmi", "SURFACE", "2026-05-01", 0),
    {
      id: "ems-unpaid",
      userId: collector,
      title: "Not paid",
      shop: "HLJ",
      status: "Ordered",
      paid: false,
      orderDate: "2026-03-01",
      shippingMethod: "EMS",
      shippingFee: 9000,
    },
  ]);
  await db.insert(collection).values([
    {
      id: "in-year-end",
      userId: collector,
      itemId: "figure",
      orderId: "ems-year-end",
      price: 10_000,
    },
    { id: "in-free", userId: collector, itemId: "figure", orderId: "ems-free", price: 8000 },
  ]);
});

type Method = {
  readonly method: string;
  readonly spend: number;
  readonly orderCount: number;
  readonly averageShipping: number;
};

const read = async (tab: "collection" | "orders" | "shipping", query: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/expenses/${tab}?${query}`, {
      headers: { "x-test-user": collector },
    }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as {
    readonly breakdown: readonly Method[];
    readonly kpis: { readonly averageShipping?: number };
    readonly months: readonly { readonly month: string; readonly spend: number }[];
  };
};

const methods = async (query: string) => {
  const { breakdown } = await read("shipping", query);
  return breakdown.map(({ method, spend, orderCount, averageShipping }) => ({
    method,
    spend,
    orderCount,
    averageShipping,
  }));
};

describe("Spend by method shows each method's paid Orders and its average per Order", () => {
  test("a free Order counts at $0, one Order is its own fee, and a method only ever free has no row", async () => {
    expect(await methods(PRESETS.thisYear)).toEqual([
      { method: "DHL", spend: 4250, orderCount: 1, averageShipping: 4250 },
      { method: "EMS", spend: 3101, orderCount: 2, averageShipping: 1551 },
      { method: "SAL", spend: 1500, orderCount: 1, averageShipping: 1500 },
    ]);
  });

  test("each preset counts the Orders paid in its own year, and an unpaid Order never counts", async () => {
    expect(await methods(PRESETS.lastYear)).toEqual([
      { method: "EMS", spend: 2000, orderCount: 1, averageShipping: 2000 },
    ]);
    expect(await methods(PRESETS.allTime)).toEqual([
      { method: "EMS", spend: 5101, orderCount: 3, averageShipping: 1700 },
      { method: "DHL", spend: 4250, orderCount: 1, averageShipping: 4250 },
      { method: "SAL", spend: 1500, orderCount: 1, averageShipping: 1500 },
    ]);
  });

  test("a Shop filter narrows the count and the average with the rest of the tab", async () => {
    expect(await methods(`${PRESETS.thisYear}&shop=AmiAmi`)).toEqual([
      { method: "EMS", spend: 3101, orderCount: 1, averageShipping: 3101 },
      { method: "SAL", spend: 1500, orderCount: 1, averageShipping: 1500 },
    ]);
    expect(await methods(`${PRESETS.thisYear}&shop=HLJ`)).toEqual([
      { method: "DHL", spend: 4250, orderCount: 1, averageShipping: 4250 },
    ]);
  });

  test("the methods' Orders and Spend give the tab's Average per Order", async () => {
    for (const query of Object.values(PRESETS)) {
      const shipping = await read("shipping", query);
      const free = query === PRESETS.lastYear ? 0 : 1;
      const orders = shipping.breakdown.reduce((total, row) => total + row.orderCount, free);
      const spend = shipping.breakdown.reduce((total, row) => total + row.spend, 0);
      expect(shipping.kpis.averageShipping).toBe(Math.round(spend / orders));
    }
  });
});

test("All time's months, added up by year, match each year's preset on every tab", async () => {
  for (const tab of ["collection", "orders", "shipping"] as const) {
    const allTime = await read(tab, PRESETS.allTime);
    const yearOf = (year: string) =>
      allTime.months
        .filter((month) => month.month.startsWith(`${year}-`))
        .reduce((total, month) => total + month.spend, 0);
    const presetTotal = async (query: string) => {
      const { months } = await read(tab, query);
      return months.reduce((total, month) => total + month.spend, 0);
    };
    expect({ 2025: yearOf("2025"), 2026: yearOf("2026") }).toEqual({
      2025: await presetTotal(PRESETS.lastYear),
      2026: await presetTotal(PRESETS.thisYear),
    });
    expect(allTime.months.at(0)?.month).toBe("2025-12");
  }
});
