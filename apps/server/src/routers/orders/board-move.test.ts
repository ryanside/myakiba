import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { asc, eq } from "drizzle-orm";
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
  releaseDate: `2026-01-1${index}`,
  shippingDate: status === "Shipped" ? `2026-02-1${9 - index}` : null,
  createdAt: new Date(Date.UTC(2026, 0, 28 - index)),
});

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
  orders: z.array(z.object({ orderId: z.string(), status: z.string() })),
});
const listed = async () => {
  const response = await request("GET", "/orders/ids");
  return idsSchema.parse(await response.json()).ids;
};
const column = async (status: OrderStatus) => {
  const response = await request("GET", "/dashboard");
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
  expect(await column("Ordered")).toEqual(["rin", "len", "luka"]);
});

test("a column runs by date, and a drop in it moves that card alone", async () => {
  const before = {
    board: [await column("Ordered"), await column("Shipped")],
    page: await listed(),
  };
  const { orders, items } = await saved();

  expect(await boardMove("luka", { anchorId: "miku", placement: "after" })).toMatchObject({
    status: 200,
  });

  expect(before.board).toEqual([
    ["miku", "rin", "len", "luka"],
    ["kaito", "meiko"],
  ]);
  expect(await column("Ordered")).toEqual(["miku", "luka", "rin", "len"]);
  expect(await column("Shipped")).toEqual(["kaito", "meiko"]);
  expect(await listed()).toEqual(before.page);
  const after = await saved();
  expect(after.items).toEqual(items);
  expect(after.orders.filter(({ id }) => id !== "luka")).toEqual(
    orders.filter(({ id }) => id !== "luka"),
  );
});

test("a move on Orders leaves the board as it was", async () => {
  await request("PUT", "/orders/order", {
    movedIds: ["luka"],
    anchorId: "miku",
    placement: "before",
  });

  expect(await listed()).toEqual(["luka", "miku", "rin", "kaito", "off-board", "len", "meiko"]);
  expect(await column("Ordered")).toEqual(["miku", "rin", "len", "luka"]);
});

test("a new Order and an edited date take their own place around a card moved by hand", async () => {
  await boardMove("luka", { anchorId: "miku", placement: "after" });
  await db.insert(order).values([
    { ...added("gumi", "Ordered", 7), releaseDate: "2026-01-12" },
    { ...added("overdue", "Ordered", 8), releaseDate: "2025-11-01" },
  ]);
  await db.update(order).set({ releaseDate: "2026-03-01" }).where(eq(order.id, "rin"));

  expect(await column("Ordered")).toEqual(["overdue", "miku", "luka", "gumi", "len", "rin"]);
});

test("a card dragged back where its date has it follows its date again", async () => {
  const before = await saved();
  const away = await boardMove("luka", { anchorId: "rin", placement: "before" });
  const moved = await column("Ordered");
  const back = await boardMove("luka", { anchorId: "len", placement: "after" });

  expect([away.status, back.status]).toEqual([200, 200]);
  expect(moved).toEqual(["miku", "luka", "rin", "len"]);
  expect(await saved()).toEqual(before);
});

test("a status that is put back puts a moved card back where it was dropped", async () => {
  await boardMove("luka", { anchorId: "miku", placement: "after" });
  const dropped = await column("Ordered");
  for (const status of ["Shipped", "Ordered"]) {
    const edit = { order: { status }, cascadeOptions: [] };
    const { status: answer } = await request("PUT", `/orders/luka?today=${TODAY}`, edit);
    expect(answer).toBe(200);
  }

  expect(dropped).toEqual(["miku", "luka", "rin", "len"]);
  expect(await column("Ordered")).toEqual(dropped);
});

test("a card fits between any two, though they share a day and the moment they were added", async () => {
  const twin = { ...added("twin", "Ordered", 0), releaseDate: "2026-02-01" };
  const twins = ["a", "b", "c", "d"];
  await db.insert(order).values(twins.map((id) => ({ ...twin, id, title: id })));
  const ordered = await column("Ordered");
  const twinsInOrder = ordered.filter((id) => twins.includes(id));

  for (let drop = 0; drop < 60; drop += 1) {
    const moved = drop % 2 === 0 ? "luka" : "len";
    const answer = await boardMove(moved, { anchorId: twinsInOrder[1], placement: "before" });
    expect(answer.status).toBe(200);
  }

  const [first, ...others] = twinsInOrder.map((id) => [id]);
  expect(await column("Ordered")).toEqual(
    ["miku", "rin", first ?? [], "luka", "len", others.flat()].flat(),
  );
});

test("a card keeps a place at the top, at the end and among undated cards", async () => {
  await db.insert(order).values({ ...added("undated", "Shipped", 7), shippingDate: null });
  const byDate = await column("Shipped");

  await boardMove("kaito", { anchorId: "undated", placement: "after" });
  const atTheEnd = await column("Shipped");
  await boardMove("meiko", { anchorId: "kaito", placement: "before" });
  const amongUndated = await column("Shipped");
  await boardMove("kaito", { anchorId: "undated", placement: "before" });
  await boardMove("meiko", { anchorId: "kaito", placement: "before" });

  expect([byDate, atTheEnd, amongUndated, await column("Shipped")]).toEqual([
    ["kaito", "meiko", "undated"],
    ["meiko", "undated", "kaito"],
    ["undated", "meiko", "kaito"],
    ["meiko", "kaito", "undated"],
  ]);
});

const edit = <Change>(change: Change) =>
  ["/orders/luka", { order: change, cascadeOptions: [] }] as const;
const fillShipped = [
  "/orders/fill",
  { orderIds: ["luka"], fill: { field: "status", value: "Shipped" } },
] as const;

test.each([
  ["an edited status", edit({ status: "Shipped" }), "Shipped", ["luka", "kaito", "meiko"]],
  ["a filled status", fillShipped, "Shipped", ["luka", "kaito", "meiko"]],
  [
    "an edited release date",
    edit({ releaseDate: { start: "2026-01-13", precision: "day" } }),
    "Ordered",
    ["miku", "rin", "luka", "len"],
  ],
  ["another edit", edit({ notes: "Paid by card" }), "Ordered", ["miku", "luka", "rin", "len"]],
  [
    "a date of another column",
    edit({ orderDate: "2026-01-02" }),
    "Ordered",
    ["miku", "luka", "rin", "len"],
  ],
] as const)(
  "%s puts a moved card where its column's date has it, or leaves it when that did not change",
  async (_, [path, body], status, cards) => {
    await boardMove("luka", { anchorId: "rin", placement: "before" });

    const answer = await request("PUT", `${path}?today=${TODAY}`, body);
    expect(answer.status).toBe(200);

    expect(await column(status)).toEqual([...cards]);
  },
);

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
  [
    "beside a card of another column",
    "miku",
    { status: "Shipped", anchorId: "rin", placement: "after" },
    404,
  ],
  [
    "in its own column beside a card of another",
    "miku",
    { anchorId: "kaito", placement: "after" },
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
