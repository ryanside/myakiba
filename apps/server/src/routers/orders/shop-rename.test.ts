import { beforeEach, describe, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { asc, eq, inArray, sql } from "drizzle-orm";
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
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const { default: ordersRouter } = await import("./index");
const { default: vocabularyRouter } = await import("../vocabulary/index");
const { default: collectionRouter } = await import("../collection/index");
const app = new Elysia({ prefix: "/api" })
  .use(ordersRouter)
  .use(vocabularyRouter)
  .use(collectionRouter);

const userId = "user-1";

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db.insert(order).values([
    { id: "order-1", userId, title: "AmiAmi preorder", shop: "AmiAmi" },
    { id: "order-2", userId, title: "HLJ preorder", shop: "HLJ" },
  ]);
  // The Order Item comes first, so a rename reaches it before the item the test holds.
  await db.insert(collection).values({
    id: "c-ordered",
    userId,
    itemId: "item-1",
    orderId: "order-1",
    status: "Ordered",
    shop: "AmiAmi",
  });
  await db
    .insert(collection)
    .values({ id: "c-shelf", userId, itemId: "item-1", status: "Owned", shop: "AmiAmi" });
});

const send = async (method: string, path: string, body: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api${path}?today=2026-06-15`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body,
    }),
  );
  return response.status;
};

async function holding(write: (tx: Tx) => PromiseLike<object>) {
  const locked = Promise.withResolvers<null>();
  const commit = Promise.withResolvers<null>();
  const open = db.transaction(async (tx) => {
    await write(tx);
    locked.resolve(null);
    await commit.promise;
  });
  await locked.promise;
  return async () => {
    commit.resolve(null);
    await open;
  };
}
const locking = (id: string) => (tx: Tx) =>
  tx
    .select({ id: collection.id })
    .from(collection)
    .where(eq(collection.id, id))
    .for("no key update");
const holdingTheShelfItem = () => holding(locking("c-shelf"));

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

const mergeOf = (orderIds: string[]) =>
  JSON.stringify({
    orderIds,
    newOrder: {
      status: "Ordered",
      paid: false,
      title: "Combined shipment",
      shop: "HLJ",
      orderDate: null,
      releaseDate: null,
      paymentDate: null,
      shippingDate: null,
      collectionDate: null,
      shippingMethod: "EMS",
      shippingFee: 0,
      taxes: 0,
      duties: 0,
      tariffs: 0,
      miscFees: 0,
      notes: "",
    },
    cascadeOptions: [],
  });

test.each([
  {
    write: "a delete of an Order from that shop",
    call: () => send("DELETE", "/orders/", JSON.stringify({ orderIds: ["order-1"] })),
    left: [{ id: "c-shelf", shop: "Amiami JP" }],
  },
  {
    write: "a merge of an Order from that shop",
    call: () => send("POST", "/orders/merge", mergeOf(["order-1", "order-2"])),
    left: [
      { id: "c-ordered", shop: "Amiami JP" },
      { id: "c-shelf", shop: "Amiami JP" },
    ],
  },
])("a shop rename and $write at once both finish", async ({ call, left }) => {
  const commit = await holdingTheShelfItem();

  const renamed = send(
    "POST",
    "/vocabulary/shops/rename",
    JSON.stringify({ from: ["AmiAmi"], to: "Amiami JP" }),
  );
  await waitForLockWaits(1);
  const written = call();
  await waitForLockWaits(2);
  await commit();

  expect({ renamed: await renamed, written: await written }).toEqual({
    renamed: 200,
    written: 200,
  });
  expect(
    await db
      .select({ id: collection.id, shop: collection.shop })
      .from(collection)
      .orderBy(asc(collection.id)),
  ).toEqual([...left]);
});

const LATER = "00000000-0000-0000-0000-000000000001";
const renameAmiAmi = () =>
  send("POST", "/vocabulary/shops/rename", JSON.stringify({ from: ["AmiAmi"], to: "Amiami JP" }));
const orderOne = async () => {
  const [found] = await db
    .select({ shop: order.shop, releaseDate: order.releaseDate })
    .from(order)
    .where(eq(order.id, "order-1"));
  return found;
};

describe("a shop rename holds that shop's Orders while it waits for its items", () => {
  beforeEach(async () => {
    await db
      .insert(item_release)
      .values({ id: LATER, itemId: "item-1", date: "2027-06-01", datePrecision: "day" });
  });

  test("a move of an item with a later release into one of them finishes too", async () => {
    await db.update(collection).set({ releaseId: LATER }).where(eq(collection.id, "c-shelf"));
    const commit = await holding(locking("c-ordered"));

    const renamed = renameAmiAmi();
    await waitForLockWaits(1);
    const moved = send(
      "PUT",
      "/orders/move-items",
      JSON.stringify({ targetOrderId: "order-1", collectionIds: ["c-shelf"] }),
    );
    await waitForLockWaits(2);
    await commit();

    expect({ renamed: await renamed, moved: await moved }).toEqual({ renamed: 200, moved: 200 });
    expect(await orderOne()).toEqual({ shop: "Amiami JP", releaseDate: "2027-06-01" });
  });

  test("an edit of an item moved into one of them meanwhile finishes too", async () => {
    const commit = await holding((tx) =>
      tx.update(collection).set({ orderId: "order-1" }).where(eq(collection.id, "c-shelf")),
    );

    const edited = send(
      "PUT",
      "/collection/c-shelf",
      JSON.stringify({
        status: "Owned",
        count: 1,
        score: "0",
        price: 0,
        shop: "Amiami JP",
        orderDate: null,
        paymentDate: null,
        shippingDate: null,
        collectionDate: null,
        shippingMethod: "EMS",
        tags: [],
        notes: "Moved",
        releaseId: LATER,
        condition: "New",
      }),
    );
    await waitForLockWaits(1);
    const renamed = renameAmiAmi();
    await waitForLockWaits(2);
    await commit();

    expect({ renamed: await renamed, edited: await edited }).toEqual({ renamed: 200, edited: 200 });
    expect(await orderOne()).toEqual({ shop: "Amiami JP", releaseDate: "2027-06-01" });
  });
});

test("a shop rename of Order Items alone and a merge of their Orders at once both finish", async () => {
  await db.insert(order).values({ id: "order-3", userId, title: "HLJ restock", shop: "HLJ" });
  // c-b lies first in the table, so a statement that reads the rows in table order meets it first.
  for (const id of ["c-b", "c-a"]) {
    await db.insert(collection).values({
      id,
      userId,
      itemId: "item-1",
      orderId: "order-2",
      status: "Ordered",
      shop: "AmiAmi",
    });
  }
  const commit = await holding(locking("c-b"));

  const merged = send("POST", "/orders/merge", mergeOf(["order-2", "order-3"]));
  await waitForLockWaits(1);
  const renamed = renameAmiAmi();
  await waitForLockWaits(2);
  await commit();

  expect({ renamed: await renamed, merged: await merged }).toEqual({ renamed: 200, merged: 200 });
  expect(
    await db
      .select({ id: collection.id, shop: collection.shop })
      .from(collection)
      .where(inArray(collection.id, ["c-a", "c-b"]))
      .orderBy(asc(collection.id)),
  ).toEqual([
    { id: "c-a", shop: "Amiami JP" },
    { id: "c-b", shop: "Amiami JP" },
  ]);
});

test.each([
  {
    row: "an Order",
    arrange: () =>
      db.insert(order).values({ id: "order-0", userId, title: "HLJ restock", shop: "HLJ" }),
    hold: (tx: Tx) =>
      tx.select({ id: order.id }).from(order).where(eq(order.id, "order-1")).for("no key update"),
    take: () => send("PUT", "/orders/order-0", `{"order":{"shop":"AmiAmi"},"cascadeOptions":[]}`),
    path: "/orders/order",
    movedId: "order-0",
    shops: () => db.select({ id: order.id, shop: order.shop }).from(order).orderBy(asc(order.id)),
    left: [
      { id: "order-0", shop: "AmiAmi" },
      { id: "order-1", shop: "Amiami JP" },
      { id: "order-2", shop: "HLJ" },
    ],
  },
  {
    row: "a Collection Item",
    arrange: () =>
      db
        .insert(collection)
        .values({ id: "c-box", userId, itemId: "item-1", status: "Owned", shop: "HLJ" }),
    hold: locking("c-shelf"),
    take: () => send("PUT", "/collection/c-box", `{"shop":"AmiAmi"}`),
    path: "/collection/order",
    movedId: "c-box",
    shops: () =>
      db
        .select({ id: collection.id, shop: collection.shop })
        .from(collection)
        .orderBy(asc(collection.id)),
    left: [
      { id: "c-box", shop: "AmiAmi" },
      { id: "c-ordered", shop: "Amiami JP" },
      { id: "c-shelf", shop: "Amiami JP" },
    ],
  },
])(
  "$row that takes the old shop while a rename runs keeps it, and a move of it at once finishes",
  async ({ arrange, hold, take, path, movedId, shops, left }) => {
    await arrange();
    const commit = await holding(hold);

    const renamed = renameAmiAmi();
    await waitForLockWaits(1);
    expect(await take()).toBe(200);
    const moved = send(
      "PUT",
      path,
      JSON.stringify({ movedIds: [movedId], anchorId: null, placement: "after" }),
    );
    await waitForLockWaits(2);
    await commit();

    expect({ renamed: await renamed, moved: await moved }).toEqual({ renamed: 200, moved: 200 });
    expect(await shops()).toEqual([...left]);
  },
);
