import { beforeEach, describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import type { CalendarMonthSummary } from "@myakiba/contracts/calendar/schema";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { createTestDatabase } from "../../../test/database";
import "../../../test/session";

const { collection, item, item_release, order, wishlistItem } = figureSchema;

const db = await createTestDatabase();
const { default: calendarRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(calendarRouter);

const userId = "user-1";

beforeEach(async () => {
  await db.execute('DELETE FROM "user"');
  await db.insert(authSchema.user).values([
    { id: userId, name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: "user-2", name: "Aki", email: "a@example.com", username: "aki" },
  ]);
  await db.insert(item).values([
    { id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "item-2", ownerId: "user-2", externalId: 187, title: "Figma Rin" },
  ]);
  await db.insert(item_release).values([
    {
      id: "00000000-0000-0000-0000-000000000001",
      itemId: "item-1",
      date: "2026-03-31",
      datePrecision: "day",
      price: 5000,
    },
    {
      id: "00000000-0000-0000-0000-000000000002",
      itemId: "item-2",
      date: "2026-03-01",
      datePrecision: "day",
    },
    {
      id: "00000000-0000-0000-0000-000000000003",
      itemId: "item-1",
      date: "2026-04-01",
      datePrecision: "day",
    },
  ]);
  await db.insert(order).values([
    { id: "order-1", userId, title: "March preorder", releaseDate: "2026-03-15", shippingFee: 500 },
    { id: "order-2", userId, title: "April preorder", releaseDate: "2026-04-15" },
    { id: "order-3", userId: "user-2", title: "Other user's order", releaseDate: "2026-03-15" },
  ]);
  await db.insert(collection).values([
    {
      id: "c-1",
      userId,
      itemId: "item-1",
      orderId: "order-1",
      releaseId: "00000000-0000-0000-0000-000000000001",
      price: 4000,
    },
    {
      id: "c-other",
      userId: "user-2",
      itemId: "item-2",
      orderId: "order-3",
      releaseId: "00000000-0000-0000-0000-000000000002",
    },
  ]);
});

type OrdersView = { readonly orders: readonly { readonly title: string }[] };
type ItemsView = { readonly items: readonly { readonly releaseDate: ReleaseDate }[] };
type WishlistReleases = readonly {
  readonly title: string;
  readonly releaseDate: ReleaseDate;
  readonly price: number | null;
  readonly priceCurrency: string | null;
}[];
type Money = {
  readonly orderCount: number;
  readonly orderTotal: number;
  readonly unpaidCosts: number;
};

const call = <T extends object>(query: string) => get<T>(`?${query}`);

const get = async <T extends object>(path: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/calendar${path}`, { headers: { "x-test-user": userId } }),
  );
  return { status: response.status, body: (await response.json()) as T };
};

describe("the calendar answers as before", () => {
  test("the items view lists the viewer's releases in the month", async () => {
    expect(await call("view=items&month=3&year=2026")).toEqual({
      status: 200,
      body: {
        view: "items",
        month: 3,
        year: 2026,
        items: [
          {
            releaseId: "00000000-0000-0000-0000-000000000001",
            itemId: "item-1",
            itemExternalId: 186,
            title: "Nendoroid Hatsune Miku",
            image: null,
            category: null,
            price: 5000,
            priceCurrency: null,
            releaseDate: { start: "2026-03-31", precision: "day" },
          },
        ],
      },
    });
  });

  test("the orders view lists the viewer's orders released in the month", async () => {
    expect(await call("view=orders&month=3&year=2026")).toEqual({
      status: 200,
      body: {
        view: "orders",
        month: 3,
        year: 2026,
        orders: [
          {
            orderId: "order-1",
            title: "March preorder",
            shop: "",
            status: "Ordered",
            paid: false,
            releaseDate: { start: "2026-03-15", precision: "day" },
            itemCount: 1,
            images: [],
            total: 4500,
          },
        ],
      },
    });
  });
});

describe("the Paid filter", () => {
  beforeEach(async () => {
    await db.insert(item_release).values({
      id: "00000000-0000-0000-0000-000000000004",
      itemId: "item-1",
      date: "2026-03-20",
      datePrecision: "day",
    });
    await db
      .insert(order)
      .values({ id: "order-paid", userId, title: "Paid", paid: true, releaseDate: "2026-03-20" });
    await db.insert(collection).values({
      id: "c-paid",
      userId,
      itemId: "item-1",
      orderId: "order-paid",
      releaseId: "00000000-0000-0000-0000-000000000004",
      price: 1000,
    });
  });

  const releases = async (query: string) => {
    const { body } = await call<ItemsView>(`view=items&month=3&year=2026${query}`);
    return body.items.map((row) => row.releaseDate.start);
  };
  const titles = async (query: string) => {
    const { body } = await call<OrdersView>(`view=orders&month=3&year=2026${query}`);
    return body.orders.map((row) => row.title);
  };

  test("keeps only the Paid or the Unpaid Orders", async () => {
    expect(await titles("")).toEqual(["March preorder", "Paid"]);
    expect(await titles("&paid=true")).toEqual(["Paid"]);
    expect(await titles("&paid=false")).toEqual(["March preorder"]);
  });

  test("keeps the releases of Order Items by their Order's Paid", async () => {
    expect(await releases("")).toEqual(["2026-03-20", "2026-03-31"]);
    expect(await releases("&paid=true")).toEqual(["2026-03-20"]);
    expect(await releases("&paid=false")).toEqual(["2026-03-31"]);
  });

  test("counts a Collection Item outside an Order as paid", async () => {
    await db.insert(collection).values({
      id: "c-loose",
      userId,
      itemId: "item-1",
      releaseId: "00000000-0000-0000-0000-000000000001",
      status: "Owned",
    });
    expect(await releases("&paid=true")).toEqual(["2026-03-20", "2026-03-31"]);
  });
});

describe("the month's Wishlist releases", () => {
  const wish = (itemId: string, forUser = userId) =>
    db.insert(wishlistItem).values({ userId: forUser, itemId });

  test("are every Item Release of a Wishlist Item in the month, priced only where the Wishlist prices it", async () => {
    await db.insert(item).values({ id: "item-3", ownerId: userId, title: "Rin" });
    await db.insert(item_release).values([
      {
        itemId: "item-3",
        date: "2026-03-01",
        datePrecision: "month",
        price: 9000,
        priceCurrency: "JPY",
      },
      {
        itemId: "item-3",
        date: "2026-03-10",
        datePrecision: "day",
        price: 9900,
        priceCurrency: "JPY",
      },
    ]);
    await wish("item-3");

    const { status, body } = await get<WishlistReleases>("/wishlist?month=3&year=2026");
    expect(status).toBe(200);
    expect(body.map((row) => [row.title, row.releaseDate, row.price, row.priceCurrency])).toEqual([
      ["Rin", { start: "2026-03-01", precision: "month" }, null, null],
      ["Rin", { start: "2026-03-10", precision: "day" }, 9900, "JPY"],
    ]);
  });

  test("leave out Items not on the Wishlist and another user's Wishlist, and add nothing to the month's money", async () => {
    await wish("item-2", "user-2");
    const before = await get<Money>("/money?month=4&year=2026");
    expect(await get<WishlistReleases>("/wishlist?month=3&year=2026")).toEqual({
      status: 200,
      body: [],
    });
    expect(await get<WishlistReleases>("/wishlist?month=4&year=2026")).toEqual({
      status: 200,
      body: [],
    });

    await wish("item-1");
    const { body } = await get<WishlistReleases>("/wishlist?month=4&year=2026");
    expect(body.map((row) => row.title)).toEqual(["Nendoroid Hatsune Miku"]);
    expect(await get<Money>("/money?month=4&year=2026")).toEqual(before);
  });
});

test("a month with no Orders has no Orders to count", async () => {
  expect(await get<Money>("/money?month=5&year=2026")).toEqual({
    status: 200,
    body: { orderCount: 0, orderTotal: 0, unpaidCosts: 0 },
  });
});

describe("the months that hold releases", () => {
  const months = async (query: string) => {
    const { body } = await get<readonly CalendarMonthSummary[]>(`/months?${query}`);
    return body;
  };
  const release = (n: number) => `00000000-0000-0000-0000-0000000000${n}`;

  beforeEach(async () => {
    await db.insert(item).values([
      { id: "item-3", ownerId: userId, externalId: 3, title: "Rin", legacyImageUrl: "/rin.jpg" },
      { id: "item-4", ownerId: userId, externalId: 4, title: "Luka", legacyImageUrl: "/luka.jpg" },
      {
        id: "item-5",
        ownerId: userId,
        externalId: 5,
        title: "Kaito",
        legacyImageUrl: "/kaito.jpg",
      },
    ]);
    await db.insert(item_release).values([
      { id: release(10), itemId: "item-3", date: "2026-03-01", datePrecision: "month" },
      { id: release(11), itemId: "item-4", date: "2026-03-20", datePrecision: "day" },
      { id: release(12), itemId: "item-5", date: "2025-01-01", datePrecision: "year" },
      { id: release(13), itemId: "item-5", date: "2026-12-31", datePrecision: "day" },
    ]);
    await db.insert(order).values([
      { id: "order-paid", userId, title: "Paid", paid: true, releaseDate: "2026-03-15" },
      { id: "order-undated", userId, title: "Undated" },
    ]);
    await db.insert(collection).values([
      { id: "c-3", userId, itemId: "item-3", orderId: "order-paid", releaseId: release(10) },
      { id: "c-3b", userId, itemId: "item-3", orderId: "order-1", releaseId: release(10) },
      { id: "c-4", userId, itemId: "item-4", orderId: "order-paid", releaseId: release(11) },
      { id: "c-5", userId, itemId: "item-5", releaseId: release(12), status: "Owned" },
    ]);
    await db.insert(wishlistItem).values([
      { userId, itemId: "item-4" },
      { userId, itemId: "item-5" },
      { userId: "user-2", itemId: "item-2" },
    ]);
  });

  type Release = { readonly releaseId: string };
  type Shown = {
    readonly items?: readonly Release[];
    readonly orders?: readonly { readonly orderId: string }[];
  };
  const shownIn = async (query: string, year: number, month: number) => {
    const when = `month=${month}&year=${year}`;
    const { body } = await call<Shown>(`${query}&${when}`);
    const { body: wished } = await get<readonly Release[]>(`/wishlist?${when}`);
    const releases = [...(body.items ?? []), ...(query.includes("wishlist=true") ? wished : [])];
    const ids = new Set(releases.map(({ releaseId }) => releaseId));
    return { year, month, count: ids.size + (body.orders ?? []).length };
  };

  test.each(
    ["items", "orders"].flatMap((view) =>
      ["", "&paid=true", "&paid=false"].flatMap((paid) =>
        ["", "&wishlist=true"].map((wishlist) => `view=${view}${paid}${wishlist}`),
      ),
    ),
  )("count the cards each month shows with %s", async (query) => {
    const listed = await months(query);
    const shown = await Promise.all(
      [2025, 2026].flatMap((year) =>
        Array.from({ length: 12 }, (_, index) => shownIn(query, year, index + 1)),
      ),
    );

    expect(listed.length).toBeGreaterThan(0);
    expect(listed.map(({ year, month, count }) => ({ year, month, count }))).toEqual(
      shown.filter(({ count }) => count > 0),
    );
  });

  test("come oldest first, with each release once and its picture by date, then title", async () => {
    expect(await months("view=items&wishlist=true")).toEqual([
      { year: 2025, month: 1, count: 1, images: ["/kaito.jpg"] },
      { year: 2026, month: 3, count: 3, images: ["/rin.jpg", "/luka.jpg"] },
      { year: 2026, month: 12, count: 1, images: ["/kaito.jpg"] },
    ]);
  });

  test("start at the first year the Calendar opens, so a year typed as 27 names no month", async () => {
    await db
      .insert(order)
      .values({ id: "order-27", userId, title: "Typo", releaseDate: "0027-04-01" });

    const listed = await months("view=orders");
    expect(listed.map(({ year }) => year)).toEqual([2026, 2026]);
  });

  test("show the first picture of each Order, and four at most", async () => {
    expect(await months("view=orders")).toEqual([
      { year: 2026, month: 3, count: 2, images: ["/rin.jpg", "/luka.jpg"] },
      { year: 2026, month: 4, count: 1, images: [] },
    ]);

    await db.insert(item).values(
      [1, 2, 3, 4].map((n) => ({
        id: `item-early-${n}`,
        ownerId: userId,
        title: `Early ${n}`,
        legacyImageUrl: `/early-${n}.jpg`,
      })),
    );
    await db.insert(order).values(
      [4, 3, 2, 1].map((n) => ({
        id: `order-early-${n}`,
        userId,
        title: `Early ${n}`,
        releaseDate: "2026-03-02",
      })),
    );
    await db.insert(collection).values(
      [1, 2, 3, 4].map((n) => ({
        id: `c-early-${n}`,
        userId,
        itemId: `item-early-${n}`,
        orderId: `order-early-${n}`,
      })),
    );

    const [march] = await months("view=orders");
    expect(march).toEqual({
      year: 2026,
      month: 3,
      count: 6,
      images: ["/early-1.jpg", "/early-2.jpg", "/early-3.jpg", "/early-4.jpg"],
    });
  });

  test("leave out every other user's releases, Orders and Wishlist", async () => {
    await db.execute(`DELETE FROM "user" WHERE id = '${userId}'`);
    await db
      .insert(authSchema.user)
      .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });

    expect(await months("view=items&wishlist=true")).toEqual([]);
    expect(await months("view=orders&wishlist=true")).toEqual([]);
  });
});
