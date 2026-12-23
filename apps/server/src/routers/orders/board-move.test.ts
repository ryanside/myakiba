import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { asc } from "drizzle-orm";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, order } from "@myakiba/db/schema/figure";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { createTestDatabase } from "../../../test/database";

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: { getSession: async () => ({ user: { id: "user-1" }, session: { id: "session-1" } }) },
  },
}));

const db = await createTestDatabase();
const { default: ordersRouter } = await import("./index");
const { default: dashboardRouter } = await import("../dashboard/index");
const app = new Elysia({ prefix: "/api" }).use(ordersRouter).use(dashboardRouter);

const userId = "user-1";
const TODAY = "2026-06-15";

const added = (id: string, status: OrderStatus, index: number) => ({
  id,
  userId,
  title: id,
  status,
  createdAt: new Date(Date.UTC(2026, 0, 28 - index)),
});

/** From the newest: miku, rin, len and luka Ordered, kaito and meiko Shipped, and an old Owned one. */
beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Collector", email: "c@example.com", username: "collector" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db
    .insert(order)
    .values([
      added("miku", "Ordered", 0),
      added("rin", "Ordered", 1),
      added("kaito", "Shipped", 2),
      { ...added("off-board", "Owned", 3), collectionDate: "2019-01-01" },
      added("len", "Ordered", 4),
      added("meiko", "Shipped", 5),
      added("luka", "Ordered", 6),
    ]);
  await db.insert(collection).values([
    { id: "with-order", userId, itemId: "item-1", orderId: "miku", status: "Ordered" },
    { id: "ahead", userId, itemId: "item-1", orderId: "miku", status: "Owned" },
  ]);
});

const request = <Body>(method: string, path: string, body?: Body) =>
  app.handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "content-type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    }),
  );
const boardMove = async <Body>(orderId: string, body: Body) => {
  const response = await request("PUT", `/orders/${orderId}/board-move?today=${TODAY}`, body);
  return { status: response.status, body: await response.text() };
};

const idsSchema = z.object({ ids: z.array(z.string()) });
const boardSchema = z.object({
  sort: z.enum(["date", "manual"]),
  orders: z.array(z.object({ orderId: z.string(), status: z.string() })),
});
const listed = async (query = "") => {
  const response = await request("GET", `/orders/ids${query}`);
  return idsSchema.parse(await response.json()).ids;
};
const column = async (status: OrderStatus) => {
  const response = await request("GET", "/dashboard?sort=manual");
  const { orders } = boardSchema.parse(await response.json());
  return orders.filter((card) => card.status === status).map(({ orderId }) => orderId);
};
const saved = async () => ({
  orders: await db.select().from(order).orderBy(asc(order.id)),
  items: await db.select().from(collection).orderBy(asc(collection.id)),
});

test("a drop in another column saves the status, its date, its items' status and the place", async () => {
  expect(
    await boardMove("miku", { status: "Shipped", anchorId: "kaito", placement: "after" }),
  ).toEqual({ status: 200, body: "Order moved" });

  const { orders, items } = await saved();
  expect(orders.find(({ id }) => id === "miku")).toMatchObject({
    status: "Shipped",
    shippingDate: TODAY,
    collectionDate: null,
  });
  expect(items.map(({ id, status, shippingDate }) => [id, status, shippingDate])).toEqual([
    ["ahead", "Owned", null],
    ["with-order", "Shipped", TODAY],
  ]);
  expect(await column("Shipped")).toEqual(["kaito", "miku", "meiko"]);
  expect(await listed()).toEqual(["rin", "kaito", "miku", "off-board", "len", "meiko", "luka"]);
});

test("a drop above the first card lands right before it, and every other Order keeps its order", async () => {
  await boardMove("luka", { status: "Shipped", anchorId: "kaito", placement: "before" });

  expect(await column("Shipped")).toEqual(["luka", "kaito", "meiko"]);
  expect(await listed()).toEqual(["miku", "rin", "luka", "kaito", "off-board", "len", "meiko"]);
});

test("a move on Orders shows on the board, and a drop on the board shows on Orders", async () => {
  await request("PUT", "/orders/order", {
    movedIds: ["luka"],
    anchorId: "miku",
    placement: "after",
  });
  await boardMove("len", { status: "Shipped", anchorId: "meiko", placement: "after" });

  expect(await column("Ordered")).toEqual(["miku", "luka", "rin"]);
  expect(await column("Ordered")).toEqual(await listed("?status=Ordered"));
  expect(await column("Shipped")).toEqual(await listed("?status=Shipped"));
});

test.each([
  [
    "beside an Order that is gone",
    "miku",
    { status: "Shipped", anchorId: "gone", placement: "after" },
    404,
  ],
  [
    "of an Order that is gone",
    "gone",
    { status: "Shipped", anchorId: "miku", placement: "after" },
    404,
  ],
  ["beside no card", "miku", { status: "Shipped", anchorId: null, placement: "after" }, 422],
  [
    "with another field",
    "miku",
    { status: "Shipped", anchorId: "kaito", placement: "after", userId },
    422,
  ],
])(
  "a drop %s is refused, and neither its status nor its place is saved",
  async (...[, id, body, status]) => {
    const before = await saved();

    expect(await boardMove(id, body)).toMatchObject({ status });

    expect(await saved()).toEqual(before);
  },
);
