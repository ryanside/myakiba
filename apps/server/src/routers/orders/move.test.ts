import { beforeEach, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { asc, eq, sql } from "drizzle-orm";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { boardOrder } from "@/lib/board-order";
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
const { default: ordersRouter } = await import("./index");
const { default: collectionRouter } = await import("../collection/index");
const app = new Elysia({ prefix: "/api" }).use(ordersRouter).use(collectionRouter);

const userId = "user-1";
const day = (date: number) => new Date(Date.UTC(2026, 0, date));
const MOVED = { status: 200, body: "Orders moved" };
const ITEMS_MOVED = { status: 200, body: "Order items moved" };

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db.insert(order).values(
    ["order-4", "order-3", "order-2", "order-1"].map((id, index) => ({
      id,
      userId,
      title: id,
      status: "Owned" as const,
      createdAt: day(17 + index),
      updatedAt: day(1),
    })),
  );
  await db.insert(collection).values([
    { id: "e", userId, itemId: "item-1", orderId: "order-2", createdAt: day(5) },
    ...["d", "c", "b", "a"].map((id, index) => ({
      id,
      userId,
      itemId: "item-1",
      orderId: "order-1",
      createdAt: day(17 + index),
    })),
  ]);
});

const request = <Body>(method: string, path: string, body?: Body) =>
  app.handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      ...(body && { body: JSON.stringify(body) }),
    }),
  );
const send = async <Body>(method: string, path: string, body?: Body) => {
  const response = await request(method, path, body);
  return { status: response.status, body: await response.text() };
};
type Place = readonly [anchorId: string | null, placement: "before" | "after"];
const moveOf = (movedIds: readonly string[], [anchorId, placement]: Place) => ({
  movedIds,
  anchorId,
  placement,
});
const move = (movedIds: readonly string[], ...place: Place) =>
  send("PUT", "/orders/order", moveOf(movedIds, place));
const moveItems = (orderId: string, movedIds: readonly string[], ...place: Place) =>
  send("PUT", `/orders/${orderId}/items/order`, moveOf(movedIds, place));

const orderedSchema = z.object({
  ids: z.array(z.string()),
  head: z.array(z.object({ orderId: z.string() })),
});
const idsSchema = orderedSchema.pick({ ids: true });
const pageSchema = z.object({ items: z.array(z.object({ id: z.string() })) });
const readOrders = async (query = "") => {
  const response = await request("GET", `/orders/ids${query}`);
  return orderedSchema.parse(await response.json());
};
const listed = async (query = "") => {
  const { ids } = await readOrders(query);
  return ids;
};
const idsAt = async (path: string) => {
  const response = await request("GET", path);
  const { ids } = idsSchema.parse(await response.json());
  return ids;
};
const collectionIds = () => idsAt("/collection/ids");
const itemsOf = async (orderId: string) => {
  const ids = await idsAt(`/orders/${orderId}/items/ids`);
  const response = await request("GET", `/orders/${orderId}/items`);
  const { items } = pageSchema.parse(await response.json());
  expect(items.map(({ id }) => id)).toEqual(ids);
  return ids;
};

const NEW_ORDER = {
  status: "Ordered",
  paid: false,
  title: "Another Order",
  shop: "",
  orderDate: null,
  releaseDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  notes: "",
};

test("until something is moved, Manual lists Orders as Date added does, newest first", async () => {
  const newestFirst = ["order-1", "order-2", "order-3", "order-4"];

  expect(await listed()).toEqual(newestFirst);
  expect(await listed("?sort=createdAt")).toEqual(newestFirst);
});

test("a move is there on the next read, in the first rows too, and Manual ignores a direction", async () => {
  expect(await move(["order-4"], "order-1", "after")).toEqual(MOVED);

  const asked = ["order-1", "order-4", "order-2", "order-3"];
  const { ids, head } = await readOrders();
  expect(ids).toEqual(asked);
  expect(head.map(({ orderId }) => orderId)).toEqual(asked);
  expect(await listed("?sort=manual&order=asc")).toEqual(asked);
  expect(await listed("?sort=createdAt")).toEqual(["order-1", "order-2", "order-3", "order-4"]);
});

test("several Orders move together in the order they had, and to either end", async () => {
  await move(["order-3", "order-1"], null, "after");
  expect(await listed()).toEqual(["order-2", "order-4", "order-1", "order-3"]);

  await move(["order-3"], null, "before");
  expect(await listed()).toEqual(["order-3", "order-2", "order-4", "order-1"]);
});

test("a move writes no detail of an Order, not even when it was updated", async () => {
  const details = async () => {
    const rows = await db.select().from(order).orderBy(asc(order.id));
    return rows.map(({ manualRank: _manualRank, ...rest }) => rest);
  };
  const before = await details();

  await move(["order-4"], null, "before");

  expect(await details()).toEqual(before);
});

test.each([
  ["an Order that is gone", { movedIds: ["gone"], anchorId: "order-1", placement: "before" }, 404],
  ["a place that is gone", { movedIds: ["order-1"], anchorId: "gone", placement: "before" }, 404],
  ["an extra key", { movedIds: ["order-1"], anchorId: null, placement: "before", userId }, 422],
  [
    "one Order twice",
    { movedIds: ["order-1", "order-1"], anchorId: null, placement: "before" },
    422,
  ],
])("a move with %s is refused and changes nothing", async (_, body, status) => {
  await move(["order-4"], "order-1", "after");
  const before = await listed();

  expect(await send("PUT", "/orders/order", body)).toMatchObject({ status });

  expect(await listed()).toEqual(before);
});

describe("an Order's items", () => {
  test("take the order they are moved into, and the Collection page keeps its own", async () => {
    const collectionBefore = await collectionIds();

    expect(await moveItems("order-1", ["d"], "a", "before")).toEqual(ITEMS_MOVED);

    expect(await itemsOf("order-1")).toEqual(["d", "a", "b", "c"]);
    expect(await collectionIds()).toEqual(collectionBefore);
  });

  test("cannot be moved through another Order", async () => {
    expect(await moveItems("order-2", ["a"], "e", "before")).toMatchObject({ status: 404 });
    expect(await moveItems("gone", ["a"], "b", "after")).toMatchObject({ status: 404 });
    expect(await itemsOf("order-1")).toEqual(["a", "b", "c", "d"]);
  });
});

describe("where a row lands once the lists are arranged", () => {
  beforeEach(async () => {
    await move(["order-4"], null, "before");
    await moveItems("order-1", ["d"], null, "before");
    await moveItems("order-2", ["e"], null, "before");
    await send("PUT", "/collection/order", moveOf(["e"], [null, "before"]));
  });

  test("a new Order is on top", async () => {
    await db.insert(order).values({ id: "order-new", userId, title: "New" });

    expect(await listed()).toEqual(["order-new", "order-4", "order-1", "order-2", "order-3"]);
  });

  test("an item added to an Order is on top of its items, and on top of the Collection", async () => {
    await db.insert(collection).values({ id: "new", userId, itemId: "item-1", orderId: "order-1" });

    expect(await itemsOf("order-1")).toEqual(["new", "d", "a", "b", "c"]);
    expect(await collectionIds()).toEqual(["new", "e", "a", "b", "c", "d"]);
  });

  test("an item moved into an Order is on top of its items and keeps its Collection place", async () => {
    const collectionBefore = await collectionIds();

    await send("PUT", "/orders/move-items", { targetOrderId: "order-2", collectionIds: ["c"] });

    expect(await itemsOf("order-2")).toEqual(["c", "e"]);
    expect(await itemsOf("order-1")).toEqual(["d", "a", "b"]);
    expect(await collectionIds()).toEqual(collectionBefore);
  });

  test("an item moved to the Order it is in keeps its place, also beside one that joins", async () => {
    const moveToOrderOne = (ids: readonly string[]) =>
      send("PUT", "/orders/move-items", { targetOrderId: "order-1", collectionIds: ids });

    expect(await moveToOrderOne(["b"])).toMatchObject({ status: 200 });
    expect(await itemsOf("order-1")).toEqual(["d", "a", "b", "c"]);

    expect(await moveToOrderOne(["b", "e"])).toMatchObject({ status: 200 });
    expect(await itemsOf("order-1")).toEqual(["e", "d", "a", "b", "c"]);
  });

  test("an item that left an Order comes back on top of it", async () => {
    await send("DELETE", "/orders/order-1/items/c");
    await send("PUT", "/orders/move-items", { targetOrderId: "order-1", collectionIds: ["c"] });

    expect(await itemsOf("order-1")).toEqual(["c", "d", "a", "b"]);
  });

  test("merged Orders become one on top, with their items newest first", async () => {
    await send("POST", "/orders/merge", {
      orderIds: ["order-1", "order-2"],
      newOrder: NEW_ORDER,
    });

    const [merged = "", ...rest] = await listed();
    expect(rest).toEqual(["order-4", "order-3"]);
    expect(await itemsOf(merged)).toEqual(["a", "b", "c", "d", "e"]);
  });

  test("a split makes an Order on top, with its items newest first", async () => {
    await send("POST", "/orders/split", { collectionIds: ["d", "a"], newOrder: NEW_ORDER });

    const [split = "", ...rest] = await listed();
    expect(rest).toEqual(["order-4", "order-1", "order-2", "order-3"]);
    expect(await itemsOf(split)).toEqual(["a", "d"]);
    expect(await itemsOf("order-1")).toEqual(["b", "c"]);
  });
});

async function waitForLockWaits(count: number) {
  for (;;) {
    const [waiting] = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (waiting && waiting.count >= count) return;
    await Bun.sleep(10);
  }
}

async function holding(table: "order" | "collection", id: string) {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${id} FOR NO KEY UPDATE`,
    );
    locked.resolve(null);
    await release.promise;
  });
  await locked.promise;
  return async () => {
    release.resolve(null);
    await held;
  };
}

const today = "?today=2026-06-15";
const dropOnBoard = ([orderId]: readonly [string], ...[anchorId, placement]: Place) =>
  send("PUT", `/orders/${orderId}/board-move${today}`, { anchorId, placement });
const shipOnBoard = async (orderId: string, anchorId: string) => {
  await db.update(order).set({ status: "Shipped" }).where(eq(order.id, anchorId));
  return send("PUT", `/orders/${orderId}/board-move${today}`, {
    status: "Shipped",
    anchorId,
    placement: "after",
  });
};
const onBoard = async () => {
  const cards = await db.select({ id: order.id }).from(order).orderBy(boardOrder);
  return cards.map(({ id }) => id);
};
const fillOrders = () =>
  send("PUT", `/orders/fill${today}`, {
    orderIds: ["order-3", "order-2", "order-1"],
    fill: { field: "shop", value: "AmiAmi" },
  });
const fillItems = () =>
  send("PUT", `/collection/fill${today}`, {
    ids: ["e", "c", "b"],
    fill: { field: "notes", value: "Checked" },
  });

test.each([
  [
    "Orders in id order",
    ["order", "order-2"],
    fillOrders,
    () => move(["order-4"], "order-1", "after"),
  ],
  [
    "an Order before its items",
    ["order", "order-2"],
    fillOrders,
    () => moveItems("order-1", ["d"], "a", "after"),
  ],
  [
    "an Order's items in id order",
    ["collection", "b"],
    fillItems,
    () => moveItems("order-1", ["d"], "a", "after"),
  ],
  [
    "Orders in id order when it is a drop on the board",
    ["order", "order-2"],
    fillOrders,
    () => dropOnBoard(["order-3"], "order-1", "after"),
  ],
  [
    "a dropped Order's items in id order",
    ["collection", "b"],
    fillItems,
    () => shipOnBoard("order-1", "order-4"),
  ],
] as const)(
  "a move locks %s, so it and a fill at once both finish",
  async (_, [table, id], fill, moving) => {
    const release = await holding(table, id);
    const filled = fill();
    await waitForLockWaits(1);
    const answered = moving();
    await Promise.race([waitForLockWaits(2), answered]);
    await release();

    expect(await Promise.all([filled, answered])).toMatchObject([{ status: 200 }, { status: 200 }]);
  },
);

test("a move to the top waits for an item that is joining the Order, and lands above it", async () => {
  const release = await holding("collection", "e");
  const joining = send("PUT", "/orders/move-items", {
    targetOrderId: "order-1",
    collectionIds: ["e"],
  });
  await waitForLockWaits(1);
  const moving = moveItems("order-1", ["d"], null, "before");
  await Promise.race([waitForLockWaits(2), moving]);
  await release();

  const [{ status }, answer] = await Promise.all([joining, moving]);
  expect(status).toBe(200);
  expect(answer).toEqual(ITEMS_MOVED);
  expect(await itemsOf("order-1")).toEqual(["d", "a", "b", "c", "e"]);
});

test("a move of an Order's items waits for an item that is leaving, and gives it no place", async () => {
  const release = await holding("collection", "c");
  const leaving = send("PUT", "/orders/move-items", {
    targetOrderId: "order-2",
    collectionIds: ["c"],
  });
  await waitForLockWaits(1);
  const moving = moveItems("order-1", ["d"], null, "before");
  await Promise.race([waitForLockWaits(2), moving]);
  await release();

  expect(await Promise.all([leaving, moving])).toMatchObject([{ status: 200 }, ITEMS_MOVED]);
  expect(await itemsOf("order-1")).toEqual(["d", "a", "b"]);
  expect(await itemsOf("order-2")).toEqual(["c", "e"]);
});

const lockWaitsOf = (start: typeof move | typeof dropOnBoard) => (start === move ? 1 : 0);

test.each([
  ["two moves on Orders", move, move, [4, 1, 3, 2], [4, 3, 2, 1]],
  ["two drops on the board", dropOnBoard, dropOnBoard, [1, 2, 3, 4], [2, 4, 1, 3]],
  ["a drop on the board and then a move on Orders", dropOnBoard, move, [1, 3, 2, 4], [3, 2, 4, 1]],
  ["a move on Orders and then a drop on the board", move, dropOnBoard, [4, 1, 2, 3], [4, 2, 1, 3]],
] as const)("%s made at once both stay", async (_, startFirst, startSecond, page, board) => {
  const release = await holding("order", "order-2");
  const first = startFirst(["order-4"], "order-1", "before");
  await waitForLockWaits(lockWaitsOf(startFirst));
  const second = startSecond(["order-3"], "order-1", "after");
  await waitForLockWaits(lockWaitsOf(startFirst) + lockWaitsOf(startSecond));
  await release();

  expect(await Promise.all([first, second])).toMatchObject([{ status: 200 }, { status: 200 }]);
  expect(await listed()).toEqual(page.map((number) => `order-${number}`));
  expect(await onBoard()).toEqual(board.map((number) => `order-${number}`));
});

test("two cards dropped in one gap at once leave room between them for a third", async () => {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx.execute(sql`LOCK TABLE "order" IN SHARE MODE`);
    locked.resolve(null);
    await release.promise;
  });
  await locked.promise;
  const drops = ["order-2", "order-3"].map((id) => dropOnBoard([id], "order-4", "before"));
  await waitForLockWaits(2);
  release.resolve(null);
  await held;
  expect(await Promise.all(drops)).toMatchObject([{ status: 200 }, { status: 200 }]);
  const [upper = "", lower = ""] = await onBoard();

  await dropOnBoard(["order-1"], lower, "before");

  expect(await onBoard()).toEqual([upper, "order-1", lower, "order-4"]);
});
