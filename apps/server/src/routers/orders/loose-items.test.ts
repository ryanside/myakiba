import { beforeEach, describe, expect, test } from "bun:test";
import { Elysia } from "elysia";
import { asc, eq } from "drizzle-orm";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";
import "../../../test/session";
import { holdOpen, waitForLockWaits } from "../../../test/lock-waits";
import { newOrder } from "../../../test/trash";

const { collection, item, order } = figureSchema;

const db = await createTestDatabase();
const { default: ordersRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(ordersRouter);

const userId = "user-1";
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db.insert(order).values([
    { id: "order-1", userId, title: "AmiAmi preorder" },
    { id: "order-2", userId, title: "HLJ preorder" },
  ]);
  await db
    .insert(collection)
    .values({ id: "c-owned", userId, itemId: "item-1", orderId: "order-1", status: "Owned" });
});

const send = async (method: string, path: string, body: string) => {
  const response = await app.handle(
    new Request(`http://localhost/api/orders${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body,
    }),
  );
  return { status: response.status, body: await response.text() };
};

const readItems = () =>
  db
    .select({ id: collection.id, orderId: collection.orderId, status: collection.status })
    .from(collection)
    .orderBy(asc(collection.id));

const shipping = (id: string) => (tx: Tx) =>
  tx.update(collection).set({ status: "Shipped" }).where(eq(collection.id, id));
const addingOrdered = (orderId: string) => (tx: Tx) =>
  tx
    .insert(collection)
    .values({ id: "c-new", userId, itemId: "item-1", orderId, status: "Ordered" });

describe("deleting an Order never leaves an Ordered or Shipped Collection Item outside an Order", () => {
  test("an Owned Order Item shipped meanwhile is deleted with its Order", async () => {
    const commit = await holdOpen(shipping("c-owned"));

    const deleted = send("DELETE", "/", JSON.stringify({ orderIds: ["order-1"] }));
    await waitForLockWaits(1);
    await commit();

    expect(await deleted).toMatchObject({ status: 200 });
    expect(await readItems()).toEqual([]);
  });

  test("an Ordered item added to the Order meanwhile is deleted with it", async () => {
    const commit = await holdOpen(addingOrdered("order-1"));

    const deleted = send("DELETE", "/", JSON.stringify({ orderIds: ["order-1"] }));
    await waitForLockWaits(1);
    await commit();

    expect(await deleted).toMatchObject({ status: 200 });
    expect(await readItems()).toEqual([{ id: "c-owned", orderId: null, status: "Owned" }]);
  });
});

test("merging Orders moves an Ordered item added to one of them meanwhile", async () => {
  const commit = await holdOpen(addingOrdered("order-2"));

  const merged = send(
    "POST",
    "/merge",
    JSON.stringify({
      orderIds: ["order-1", "order-2"],
      newOrder,
    }),
  );
  await waitForLockWaits(1);
  await commit();

  expect(await merged).toEqual({ status: 200, body: "Orders merged successfully" });
  const [mergedOrder, ...others] = await db.select({ id: order.id }).from(order);
  if (!mergedOrder || others.length > 0) throw new Error("expected only the merged Order");
  expect(await readItems()).toEqual([
    { id: "c-new", orderId: mergedOrder.id, status: "Ordered" },
    { id: "c-owned", orderId: mergedOrder.id, status: "Owned" },
  ]);
});
