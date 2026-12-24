import { beforeEach, describe, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";

const { collection, item, item_release, order } = figureSchema;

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
const { default: collectionRouter } = await import("./index");
const { default: ordersRouter } = await import("../orders/index");
const app = new Elysia({ prefix: "/api" }).use(collectionRouter).use(ordersRouter);

const userId = "user-1";
const TODAY = "2026-06-15";
const MARCH = "00000000-0000-0000-0000-000000000001";
const APRIL = "00000000-0000-0000-0000-000000000002";
const FOREIGN = "00000000-0000-0000-0000-000000000003";

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db.insert(item).values([
    { id: "miku", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "rin", ownerId: userId, externalId: 187, title: "Nendoroid Kagamine Rin" },
  ]);
  await db.insert(item_release).values([
    { id: MARCH, itemId: "miku", date: "2026-03-01", datePrecision: "day" },
    { id: APRIL, itemId: "miku", date: "2026-04-01", datePrecision: "day" },
    { id: FOREIGN, itemId: "rin", date: "2026-05-01", datePrecision: "day" },
  ]);
  await db
    .insert(order)
    .values({ id: "order-1", userId, title: "Preorder", shop: "AmiAmi", status: "Ordered" });
  await db.insert(collection).values([
    {
      id: "ordered",
      userId,
      itemId: "miku",
      orderId: "order-1",
      status: "Ordered",
      count: 1,
      score: "7.0",
      price: 5000,
      shop: "AmiAmi",
      orderDate: "2026-01-05",
      paymentDate: "2026-01-06",
      shippingMethod: "EMS",
      tags: ["Vocaloid"],
      notes: "Gift",
      releaseId: MARCH,
      condition: "New",
    },
    { id: "loose", userId, itemId: "miku", status: "Owned" },
  ]);
});

type Json = string | number | null | readonly Json[] | { readonly [field: string]: Json };

const put = async (path: string, body: Json, query = `?today=${TODAY}`) => {
  const response = await app.handle(
    new Request(`http://localhost/api${path}${query}`, {
      method: "PUT",
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return response.status;
};
type Fields = Readonly<Record<string, Json>>;
const edit = (id: string, fields: Fields, query?: string) =>
  put(`/collection/${id}`, fields, query);

const read = async (id: string) => {
  const [row] = await db.select().from(collection).where(eq(collection.id, id));
  if (!row) throw new Error(`${id} is gone`);
  const { updatedAt: _updatedAt, ...fields } = row;
  return fields;
};

const EDITS: readonly Fields[] = [
  { count: 2 },
  { score: "9.5" },
  { price: 6200 },
  { shop: "Solaris" },
  { orderDate: "2026-02-01" },
  { paymentDate: null },
  { shippingDate: "2026-02-20" },
  { collectionDate: "2026-02-25" },
  { shippingMethod: "DHL" },
  { tags: ["Vocaloid", "Favorite"] },
  { notes: "" },
  { releaseId: APRIL },
  { releaseId: null },
  { condition: "Pre-Owned" },
  { count: 3, notes: "Two for a friend" },
];

describe("a Collection Item edit writes the fields it sends and no other", () => {
  test.each(EDITS)("%j", async (fields) => {
    const before = await read("ordered");

    expect(await edit("ordered", fields)).toBe(200);

    expect(await read("ordered")).toEqual({ ...before, ...fields } as typeof before);
  });

  test("a Count sent from a page that still shows the old Shop keeps the Shop its Order was given", async () => {
    expect(
      await put("/orders/order-1", { order: { shop: "Solaris" }, cascadeOptions: ["shop"] }),
    ).toBe(200);

    expect(await edit("ordered", { count: 2 })).toBe(200);

    expect(await read("ordered")).toMatchObject({ shop: "Solaris", count: 2 });
  });

  test("two edits of one item at once keep both fields", async () => {
    expect(
      await Promise.all([edit("ordered", { count: 2 }), edit("ordered", { price: 6200 })]),
    ).toEqual([200, 200]);

    expect(await read("ordered")).toMatchObject({ count: 2, price: 6200 });
  });
});

describe("the rules of a Collection Item edit hold for the fields it sends", () => {
  test.each([
    [{ status: "Shipped" }, { status: "Shipped", shippingDate: TODAY }],
    [{ status: "Owned" }, { status: "Owned", collectionDate: TODAY }],
    [
      { status: "Shipped", shippingDate: "2026-06-01" },
      { status: "Shipped", shippingDate: "2026-06-01" },
    ],
  ])("%j dates the item it moves", async (fields, saved) => {
    const before = await read("ordered");

    expect(await edit("ordered", fields)).toBe(200);

    expect(await read("ordered")).toEqual({ ...before, ...saved } as typeof before);
  });

  test("a status change alone keeps a date already set", async () => {
    expect(await edit("ordered", { shippingDate: "2026-06-01" })).toBe(200);
    expect(await edit("ordered", { status: "Shipped" })).toBe(200);

    expect(await read("ordered")).toMatchObject({ status: "Shipped", shippingDate: "2026-06-01" });
  });

  test("an edit that sends no status leaves a blank date of an Owned item blank", async () => {
    expect(await edit("loose", { count: 2 })).toBe(200);

    expect(await read("loose")).toMatchObject({ count: 2, status: "Owned", collectionDate: null });
  });

  test("a new release alone moves its Order's Release Date, and another field alone does not", async () => {
    const releaseDate = async () => {
      const [saved] = await db.select().from(order);
      return saved?.releaseDate;
    };
    expect(await edit("ordered", { count: 2 })).toBe(200);
    expect(await releaseDate()).toBeNull();

    expect(await edit("ordered", { releaseId: APRIL })).toBe(200);
    expect(await releaseDate()).toBe("2026-04-01");
  });

  test.each([
    ["Shipped outside an Order", "loose", { status: "Shipped" }, undefined, 409],
    ["another Item's release", "ordered", { releaseId: FOREIGN }, undefined, 404],
    ["no field", "ordered", {}, undefined, 422],
    ["a field an edit cannot write", "ordered", { count: 2, orderId: "order-1" }, undefined, 422],
    ["a Count without today", "ordered", { count: 2 }, "", 422],
  ] as const)("%s is refused and writes nothing", async (_, id, fields, query, status) => {
    const before = await read(id);

    expect(await edit(id, fields, query)).toBe(status);

    expect(await read(id)).toEqual(before);
  });
});
