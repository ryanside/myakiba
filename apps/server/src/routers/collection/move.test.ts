import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { eq, sql } from "drizzle-orm";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../../test/database";

initLogger({ enabled: false });

await mock.module("@myakiba/auth/server", () => ({
  auth: {
    handler: () => new Response(null, { status: 404 }),
    api: { getSession: async () => ({ user: { id: "user-1" }, session: { id: "session-1" } }) },
  },
}));

const db = await createTestDatabase();
const { default: collectionRouter } = await import("./index");
const { default: ordersRouter } = await import("../orders/index");
const app = new Elysia({ prefix: "/api" }).use(collectionRouter).use(ordersRouter);

const userId = "user-1";

/** The rows go in from the last id to the first, so a write that locks them as found is not in id order. */
beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db.insert(order).values({ id: "order-1", userId, title: "AmiAmi preorder" });
  await db.insert(collection).values([
    ...["c", "b", "a"].map((id, index) => ({
      id,
      userId,
      itemId: "item-1",
      createdAt: new Date(Date.UTC(2026, 0, 18 + index)),
    })),
    {
      id: "ordered",
      userId,
      itemId: "item-1",
      orderId: "order-1",
      status: "Ordered" as const,
      createdAt: new Date(Date.UTC(2026, 0, 1)),
    },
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
const send = async <Body>(method: string, path: string, body?: Body) => {
  const response = await request(method, path, body);
  return { status: response.status, body: await response.text() };
};
const idsSchema = z.object({ ids: z.array(z.string()) });
const idsAt = async (path: string) => {
  const response = await request("GET", path);
  const { ids } = idsSchema.parse(await response.json());
  return ids;
};
const listed = (query = "") => idsAt(`/collection/ids${query}`);
const move = (movedIds: readonly string[], anchorId: string | null, placement: string) =>
  send("PUT", "/collection/order", { movedIds, anchorId, placement });
const setStatus = (id: string, status: string) =>
  send("PUT", `/collection/${id}?today=2026-06-15`, { status });

test("Manual is the default order: newest first until a move, then as moved", async () => {
  expect(await listed()).toEqual(["a", "b", "c"]);

  expect(await move(["c"], "a", "after")).toEqual({ status: 200, body: "Collection items moved" });

  expect(await listed()).toEqual(["a", "c", "b"]);
  expect(await listed("?sort=createdAt")).toEqual(["a", "b", "c"]);
});

test("moving an item leaves the order of its Order's items", async () => {
  await db.insert(collection).values({
    id: "d",
    userId,
    itemId: "item-1",
    orderId: "order-1",
    createdAt: new Date(Date.UTC(2025, 0, 1)),
  });
  await move(["d"], null, "before");

  expect(await listed()).toEqual(["d", "a", "b", "c"]);
  expect(await idsAt("/orders/order-1/items/ids")).toEqual(["ordered", "d"]);
});

test("an item that leaves the Collection and comes back takes its old place", async () => {
  await db.insert(collection).values({
    id: "d",
    userId,
    itemId: "item-1",
    orderId: "order-1",
    createdAt: new Date(Date.UTC(2026, 0, 10)),
  });
  await move(["d"], "a", "after");
  expect(await listed()).toEqual(["a", "d", "b", "c"]);

  await setStatus("d", "Shipped");
  expect(await listed()).toEqual(["a", "b", "c"]);

  await setStatus("d", "Owned");
  expect(await listed()).toEqual(["a", "d", "b", "c"]);
});

test("an item that arrives for the first time is on top", async () => {
  await move(["c"], null, "before");

  await setStatus("ordered", "Owned");

  expect(await listed()).toEqual(["ordered", "c", "a", "b"]);
});

test("an item that is not in the Collection is not moved", async () => {
  expect(await move(["ordered"], "a", "after")).toMatchObject({ status: 404 });
  expect(await move(["a"], "ordered", "after")).toMatchObject({ status: 404 });
  expect(await listed()).toEqual(["a", "b", "c"]);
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

/** Starts the first write, then the second, while b is held, so that they meet there. */
async function meetingAtB<Answer>(first: () => Promise<Answer>, second: () => Promise<Answer>) {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx
      .select({ id: collection.id })
      .from(collection)
      .where(eq(collection.id, "b"))
      .for("no key update");
    locked.resolve(null);
    await release.promise;
  });
  await locked.promise;
  const earlier = first();
  await waitForLockWaits(1);
  const later = second();
  await Promise.race([waitForLockWaits(2), later]);
  release.resolve(null);
  await held;
  return Promise.all([earlier, later]);
}

test("a move locks the Collection in id order, so it and a fill at once both finish", async () => {
  const answers = await meetingAtB(
    () =>
      send("PUT", "/collection/fill?today=2026-06-15", {
        ids: ["a", "b", "c"],
        fill: { field: "notes", value: "Checked" },
      }),
    () => move(["c"], null, "before"),
  );

  expect(answers).toMatchObject([{ status: 200 }, { status: 200 }]);
});

test("two moves made at once both stay", async () => {
  const answers = await meetingAtB(
    () => move(["c"], null, "before"),
    () => move(["a"], null, "after"),
  );

  expect(answers).toMatchObject([{ status: 200 }, { status: 200 }]);
  expect(await listed()).toEqual(["c", "b", "a"]);
});
