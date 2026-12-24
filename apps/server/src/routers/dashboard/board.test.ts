import { afterAll, beforeAll, describe, expect, mock, setSystemTime, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, order } from "@myakiba/db/schema/figure";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { toDateOnlyString } from "@myakiba/utils/date-only";
import { createTestDatabase } from "../../../test/database";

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
const { default: dashboardRouter } = await import("./index");
const { default: ordersRouter } = await import("../orders/index");
const app = new Elysia({ prefix: "/api" }).use(dashboardRouter).use(ordersRouter);

type Row = typeof order.$inferInsert;
type Board = {
  readonly orders: readonly {
    readonly orderId: string;
    readonly status: OrderStatus;
  }[];
  readonly columnTotals: Readonly<Record<OrderStatus, number>>;
  readonly ordered: { readonly lastMonth: number; readonly withNoReleaseDate: number };
  readonly ownedSince: string;
};

async function get<T>(userId: string, path: string): Promise<T> {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, { headers: { "x-test-user": userId } }),
  );
  expect(response.status).toBe(200);
  return (await response.json()) as T;
}

const columnOf = ({ orders }: Board, status: OrderStatus) =>
  orders.filter((card) => card.status === status).map((card) => card.orderId);

const ordersPageCount = async (userId: string, filters: Record<string, string>) => {
  const query = new URLSearchParams(filters);
  const page = await get<{ readonly totalCount: number }>(userId, `/orders/ids?${query}`);
  return page.totalCount;
};

async function collector(id: string, rows: readonly Omit<Row, "userId" | "title">[]) {
  await db
    .insert(authSchema.user)
    .values({ id, name: id, email: `${id}@example.com`, username: id });
  await db.insert(order).values(rows.map((row) => ({ title: row.id ?? "", userId: id, ...row })));
}

const many = (
  prefix: string,
  length: number,
  row: (index: number) => Omit<Row, "id" | "userId" | "title">,
) =>
  Array.from({ length }, (_, index) => ({
    id: `${prefix}-${String(index).padStart(3, "0")}`,
    ...row(index),
  }));

const daysAfter = (start: string, days: number) =>
  toDateOnlyString(new Date(Date.parse(start) + days * 86_400_000));

beforeAll(() => {
  setSystemTime(new Date("2026-11-15T12:00:00Z"));
});

afterAll(() => {
  setSystemTime();
});

describe("the Overview board", () => {
  test("shows Ordered Orders that are overdue or could release by the end of the month after next, every Shipped one, and the ones collected in the last 30 days", async () => {
    const month = { releaseDatePrecision: "month" } as const;
    const year = { releaseDatePrecision: "year" } as const;
    await collector("relevant", [
      { id: "overdue-2024", status: "Ordered", releaseDate: "2024-05-01" },
      { id: "last-day", status: "Ordered", releaseDate: "2027-01-31" },
      {
        id: "last-month",
        status: "Ordered",
        releaseDate: "2027-01-01",
        ...month,
      },
      { id: "a-day-later", status: "Ordered", releaseDate: "2027-02-01" },
      {
        id: "a-month-later",
        status: "Ordered",
        releaseDate: "2027-02-01",
        ...month,
      },
      {
        id: "sometime-2026",
        status: "Ordered",
        releaseDate: "2026-01-01",
        ...year,
      },
      {
        id: "sometime-2027",
        status: "Ordered",
        releaseDate: "2027-01-01",
        ...year,
      },
      { id: "no-release-date", status: "Ordered" },
      { id: "added-now", status: "Ordered", releaseDate: "2028-01-01", orderDate: "2026-11-15" },
      { id: "shipped-undated", status: "Shipped" },
      { id: "shipped-2025", status: "Shipped", shippingDate: "2025-01-10" },
      { id: "shipped-now", status: "Shipped", shippingDate: "2026-11-10" },
      { id: "owned-undated", status: "Owned", releaseDate: "2026-11-02" },
      { id: "owned-31-days-ago", status: "Owned", collectionDate: "2026-10-15" },
      { id: "owned-30-days-ago", status: "Owned", collectionDate: "2026-10-16" },
      { id: "owned-now", status: "Owned", collectionDate: "2026-11-15" },
    ]);

    const board = await get<Board>("relevant", "/dashboard");

    expect({
      Ordered: columnOf(board, "Ordered"),
      Shipped: columnOf(board, "Shipped"),
      Owned: columnOf(board, "Owned"),
    }).toEqual({
      Ordered: ["overdue-2024", "sometime-2026", "last-month", "last-day"],
      Shipped: ["shipped-now", "shipped-2025", "shipped-undated"],
      Owned: ["owned-now", "owned-30-days-ago"],
    });
    expect(board.columnTotals).toEqual({ Ordered: 9, Shipped: 3, Owned: 2 });
    expect(await ordersPageCount("relevant", { status: "Ordered" })).toBe(9);
    expect(board.ordered).toEqual({ lastMonth: 1, withNoReleaseDate: 1 });
    expect(
      await ordersPageCount("relevant", { status: "Owned", colDateStart: board.ownedSince }),
    ).toBe(board.columnTotals.Owned);
  });

  test("counts the Ordered Orders it leaves out when it shows none", async () => {
    await collector("far-off", [
      { id: "far", status: "Ordered", releaseDate: "2028-01-01", orderDate: "2026-01-01" },
    ]);

    const board = await get<Board>("far-off", "/dashboard");

    expect(board.orders).toEqual([]);
    expect(board.columnTotals).toEqual({ Ordered: 1, Shipped: 0, Owned: 0 });
  });

  test("keeps every active Order when the Owned ones overflow their column", async () => {
    await collector("full", [
      ...many("owned", 80, (index) => ({
        status: "Owned",
        collectionDate: daysAfter("2026-10-17", index % 30),
      })),
      ...many("owned-before", 20, () => ({ status: "Owned", collectionDate: "2025-01-01" })),
      ...many("ordered", 20, (index) => ({
        status: "Ordered",
        releaseDate: daysAfter("2026-12-01", index),
      })),
      ...many("shipped", 15, () => ({ status: "Shipped", shippingDate: "2026-11-14" })),
    ]);

    const board = await get<Board>("full", "/dashboard");

    expect({
      Ordered: columnOf(board, "Ordered").length,
      Shipped: columnOf(board, "Shipped").length,
      Owned: columnOf(board, "Owned").length,
    }).toEqual({ Ordered: 20, Shipped: 15, Owned: 25 });
    expect(board.columnTotals).toEqual({ Ordered: 20, Shipped: 15, Owned: 80 });
  });

  test("cuts the latest releases from a full Ordered column and counts them as the Orders page does", async () => {
    await collector("preorders", [
      ...many("preorder", 90, (index) => ({
        status: "Ordered",
        releaseDate: daysAfter("2026-01-01", 89 - index),
      })),
      { id: "preorder-undated", status: "Ordered" },
    ]);

    const board = await get<Board>("preorders", "/dashboard");
    const cards = columnOf(board, "Ordered");

    expect([cards.length, cards[0], cards.at(-1)]).toEqual([25, "preorder-089", "preorder-065"]);
    expect(board.columnTotals.Ordered).toBe(91);
    expect(await ordersPageCount("preorders", { status: "Ordered" })).toBe(91);
  });
});

test.each([
  ["Overview", "/dashboard"],
  ["Monthly", "/dashboard/monthly?month=11&year=2026"],
])(
  "in Manual, the %s board cuts each column by hand order and says how many it leaves out",
  async (tab, path) => {
    const id = `manual-${tab}`;
    await collector(id, [
      ...many(`${tab}-placed`, 80, (index) => ({
        status: "Ordered",
        releaseDate: daysAfter("2026-11-01", index % 30),
        manualRank: index,
      })),
      { id: `${tab}-new`, status: "Ordered", releaseDate: "2026-11-30" },
    ]);

    const board = await get<Board>(id, `${path}${path.includes("?") ? "&" : "?"}sort=manual`);
    const cards = columnOf(board, "Ordered");

    expect([cards.length, cards[0], cards[1], cards.at(-1)]).toEqual([
      25,
      `${tab}-new`,
      `${tab}-placed-079`,
      `${tab}-placed-056`,
    ]);
    expect(board.columnTotals.Ordered).toBe(81);
  },
);

test("in Manual, Orders never placed stand on the board as they do on the Orders page", async () => {
  await collector("unplaced", [
    {
      id: "placed",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-03-01"),
      manualRank: 1,
    },
    {
      id: "oldest",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-01-01"),
    },
    {
      id: "tied-a",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-02-01"),
    },
    {
      id: "tied-c",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-02-01"),
    },
    {
      id: "tied-b",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-02-01"),
    },
    {
      id: "newest",
      status: "Ordered",
      releaseDate: "2026-11-01",
      createdAt: new Date("2026-02-02"),
    },
  ]);
  const newestFirst = ["newest", "tied-c", "tied-b", "tied-a", "oldest", "placed"];

  const board = await get<Board>("unplaced", "/dashboard?sort=manual");
  const page = await get<{ readonly ids: readonly string[] }>(
    "unplaced",
    "/orders/ids?sort=manual",
  );

  expect(columnOf(board, "Ordered")).toEqual(newestFirst);
  expect(page.ids).toEqual(newestFirst);
});

test("a card shows the pictures its Order shows on the Orders page, each once and the newest first", async () => {
  await collector("pictures", [{ id: "pictured", status: "Shipped" }]);
  await db.insert(item).values(
    ["b", "a", "c", "e", "d", null, "e"].map((image, index) => ({
      id: `item-${index}`,
      ownerId: "pictures",
      source: "custom" as const,
      title: `item ${index}`,
      legacyImageUrl: image && `https://example.com/${image}.jpg`,
    })),
  );
  await db.insert(collection).values(
    Array.from({ length: 7 }, (_, index) => ({
      userId: "pictures",
      itemId: `item-${index}`,
      orderId: "pictured",
      status: "Ordered" as const,
      tags: [],
      createdAt: new Date(Date.UTC(2026, 0, index + 1)),
    })),
  );

  type Pictured = { readonly orders: readonly { readonly itemImages: readonly string[] }[] };
  type Listed = { readonly head: readonly { readonly images: readonly string[] }[] };
  const board = await get<Pictured>("pictures", "/dashboard");
  const listed = await get<Listed>("pictures", "/orders/ids");

  expect(board.orders.map((card) => card.itemImages)).toEqual([
    ["e", "d", "c", "a"].map((name) => `https://example.com/${name}.jpg`),
  ]);
  expect(listed.head.map((row) => row.images)).toEqual(board.orders.map((card) => card.itemImages));
});

test("the Monthly board keeps its month, and a cut column counts what the Orders page lists for that month", async () => {
  await collector("monthly", [
    ...many("month-ordered", 80, (index) => ({
      status: "Ordered",
      releaseDate: daysAfter("2026-12-01", index % 31),
    })),
    ...many("month-owned", 78, (index) => ({
      status: "Owned",
      collectionDate: daysAfter("2026-12-01", index % 31),
    })),
    { id: "shipped", status: "Shipped", releaseDate: "2026-12-31" },
    { id: "undated", status: "Ordered" },
    { id: "next-month", status: "Ordered", releaseDate: "2027-01-01" },
    { id: "collected-later", status: "Owned", collectionDate: "2027-01-01" },
  ]);
  const active = { releaseDateStart: "2026-12-01", releaseDateEnd: "2026-12-31" };
  const owned = { colDateStart: "2026-12-01", colDateEnd: "2026-12-31" };

  const board = await get<Board>("monthly", "/dashboard/monthly?month=12&year=2026");

  expect(board.orders).toHaveLength(25 + 1 + 25);
  expect(board.columnTotals).toEqual({ Ordered: 80, Shipped: 1, Owned: 78 });
  expect(board.columnTotals).toEqual({
    Ordered: await ordersPageCount("monthly", { status: "Ordered", ...active }),
    Shipped: await ordersPageCount("monthly", { status: "Shipped", ...active }),
    Owned: await ordersPageCount("monthly", { status: "Owned", ...owned }),
  });
});
