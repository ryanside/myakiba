import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { eq, sql } from "drizzle-orm";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import { createTestDatabase, writeUnguarded } from "../../../test/database";

const { collection, item, list, listMember } = figureSchema;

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
const { default: listsRouter } = await import("./index");
const app = new Elysia({ prefix: "/api" }).use(listsRouter);

const userId = "user-1";

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db.insert(authSchema.user).values([
    { id: userId, name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: "user-2", name: "Aki", email: "a@example.com", username: "aki" },
  ]);
  await db.insert(item).values([
    { id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" },
    { id: "item-2", ownerId: userId, externalId: 187, title: "figma Saber" },
    { id: "aki-1", ownerId: "user-2", externalId: 186, title: "Nendoroid Hatsune Miku" },
  ]);
  await db.insert(list).values([
    { id: "list-1", userId, title: "Favorites", position: 0 },
    { id: "list-2", userId, title: "Grails", position: 1 },
    { id: "list-other", userId: "user-2", title: "Other user's list" },
  ]);
  await db.insert(listMember).values([
    { id: "member-1", listId: "list-1", userId, itemId: "item-1", position: 0 },
    { id: "member-2", listId: "list-1", userId, itemId: "item-2", position: 1 },
  ]);
});

const call = async (
  method: string,
  path: string,
  body?: Record<string, string[] | string | null>,
) => {
  const response = await app.handle(
    new Request(`http://localhost/api/lists${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.text() };
};

const ids = async (table: typeof list | typeof listMember) => {
  const rows = await db.select({ id: table.id }).from(table).orderBy(table.id);
  return rows.map(({ id }) => id);
};

test("deleting an owned list with another user's list deletes neither", async () => {
  expect(await call("DELETE", "/", { listIds: ["list-2", "list-other"] })).toEqual({
    status: 404,
    body: "List not found",
  });
  expect(await ids(list)).toEqual(["list-1", "list-2", "list-other"]);
});

test("removing a present and a missing member removes neither", async () => {
  expect(await call("DELETE", "/list-1/members", { memberIds: ["member-1", "missing"] })).toEqual({
    status: 404,
    body: "Selection not found",
  });
  expect(await ids(listMember)).toEqual(["member-1", "member-2"]);
});

test("a member whose target the owner cannot see stays a 500", async () => {
  await db
    .insert(collection)
    .values({ id: "c-other", userId: "user-2", itemId: "aki-1", status: "Owned" });
  await writeUnguarded(db, (tx) =>
    tx.insert(listMember).values({
      id: "member-dangling",
      listId: "list-1",
      userId,
      collectionId: "c-other",
      position: 2,
    }),
  );

  expect(await call("GET", "/list-1/members")).toEqual({
    status: 500,
    body: "Failed to load List",
  });
});

test("a List preview shows no picture of a Collection Item or Order another user owns", async () => {
  await db
    .update(item)
    .set({ imageKey: `items/${"a".repeat(64)}.jpg` })
    .where(eq(item.id, "aki-1"));
  await db
    .insert(figureSchema.order)
    .values({ id: "order-other", userId: "user-2", title: "Theirs" });
  await db.insert(collection).values([
    { id: "c-other", userId: "user-2", itemId: "aki-1", status: "Owned" },
    { id: "c-other-ordered", userId: "user-2", itemId: "aki-1", orderId: "order-other" },
  ]);
  await writeUnguarded(db, (tx) =>
    tx.insert(listMember).values([
      { id: "member-collection", listId: "list-2", userId, collectionId: "c-other", position: 0 },
      { id: "member-order", listId: "list-2", userId, orderId: "order-other", position: 1 },
    ]),
  );

  const { status, body } = await call("GET", "/");

  expect(status).toBe(200);
  expect(body).not.toContain("a".repeat(64));
});

test("a List preview shows no picture of an Item another user owns", async () => {
  await db
    .update(item)
    .set({ imageKey: `items/${"a".repeat(64)}.jpg` })
    .where(eq(item.id, "aki-1"));
  await writeUnguarded(db, (tx) =>
    tx
      .insert(listMember)
      .values({ id: "member-item", listId: "list-2", userId, itemId: "aki-1", position: 0 }),
  );

  const { status, body } = await call("GET", "/");

  expect(status).toBe(200);
  expect(body).not.toContain("a".repeat(64));
});

test("moving a List among Lists that share a position reads back in the order asked", async () => {
  await db.delete(list).where(eq(list.userId, userId));
  await db.insert(list).values([
    { id: "a", userId, title: "A", position: 0, createdAt: new Date("2026-01-01T00:00:00Z") },
    { id: "b", userId, title: "B", position: 0, createdAt: new Date("2026-01-02T00:00:00Z") },
    { id: "c", userId, title: "C", position: 1, createdAt: new Date("2026-01-03T00:00:00Z") },
    { id: "d", userId, title: "D", position: 2, createdAt: new Date("2026-01-04T00:00:00Z") },
  ]);

  expect(
    await call("PATCH", "/order", { movedIds: ["c"], anchorId: null, placement: "before" }),
  ).toEqual({ status: 200, body: "List order saved" });

  const response = await app.handle(
    new Request("http://localhost/api/lists", { headers: { "x-test-user": userId } }),
  );
  const { items } = (await response.json()) as { items: { id: string }[] };
  expect(items.map(({ id }) => id)).toEqual(["c", "a", "b", "d"]);
});

const { order } = figureSchema;
const { default: collectionRouter } = await import("../collection/index");
const { default: ordersRouter } = await import("../orders/index");
const writers = new Elysia({ prefix: "/api" }).use(collectionRouter).use(ordersRouter);

type Json = string | number | boolean | null | readonly Json[] | JsonObject;
type JsonObject = { readonly [key: string]: Json };

const send = async (method: string, path: string, body: JsonObject) => {
  const response = await (path.startsWith("/lists") ? app : writers).handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  return { status: response.status, body: await response.text() };
};

const newOrder = {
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
};

type Target = { collectionId: string } | { orderId: string };
type Member = { id: string; listId: string; target: Target };

async function holding(table: "list_member" | "collection" | "order", id: string) {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx.execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${id} FOR KEY SHARE`);
    locked.resolve(null);
    await release.promise;
  });
  await locked.promise;
  return async () => {
    release.resolve(null);
    await held;
  };
}

async function waitForLockWaits(count: number, finished = () => false) {
  for (;;) {
    const [waiting] = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (finished() || (waiting && waiting.count >= count)) return;
    await Bun.sleep(10);
  }
}

const c1 = { collectionId: "c-1" };
const c2 = { collectionId: "c-2" };
const oa = { orderId: "order-a" };
const ob = { orderId: "order-b" };
/**
 * A target write meets t1's members, then t2's: it takes q, then waits for z, which the test holds.
 * A List write meets p before q, so it takes p and waits for q. No List write here touches z.
 */
const oneList = (t1: Target, t2: Target): Member[] => [
  { id: "member-z", listId: "list-z", target: t2 },
  { id: "member-p", listId: "list-a", target: t2 },
  { id: "member-q", listId: "list-a", target: t1 },
];
const twoLists = (t1: Target, t2: Target): Member[] => [
  { id: "member-z", listId: "list-z", target: t2 },
  { id: "member-p", listId: "list-a", target: t2 },
  { id: "member-q", listId: "list-b", target: t1 },
];

const targetWrites = {
  "a delete of Collection Items": {
    targets: [c2, c1],
    call: () => send("DELETE", "/collection", { ids: ["c-1", "c-2"] }),
  },
  "a removal of Order Items": {
    targets: [c2, c1],
    call: () => send("DELETE", "/orders/items", { collectionIds: ["c-1", "c-2"] }),
  },
  "a delete of their Order": {
    targets: [c2, c1],
    call: () => send("DELETE", "/orders", { orderIds: ["order-a"] }),
  },
  "a merge of Orders": {
    targets: [ob, oa],
    call: () => send("POST", "/orders/merge", { orderIds: ["order-a", "order-b"], newOrder }),
  },
} as const;

const listWrites = {
  "a removal of those targets from the List": {
    layout: oneList,
    answer: { status: 200, body: JSON.stringify({ listId: "list-a", removedCount: 0 }) },
    call: (targets: readonly Target[]) =>
      send("DELETE", "/lists/targets", {
        listId: "list-a",
        targets: targets.map((target) =>
          "orderId" in target
            ? { type: "order", id: target.orderId }
            : { type: "collectionItem", id: target.collectionId },
        ),
      }),
  },
  "a removal of those members from the List": {
    layout: oneList,
    answer: { status: 404, body: "Selection not found" },
    call: () => send("DELETE", "/lists/list-a/members", { memberIds: ["member-p", "member-q"] }),
  },
  "a move of those members in the List": {
    layout: oneList,
    answer: { status: 404, body: "List or selection not found" },
    call: () =>
      send("PATCH", "/lists/list-a/members/order", {
        movedIds: ["member-q"],
        anchorId: "member-p",
        placement: "before",
      }),
  },
  "a delete of their Lists": {
    layout: twoLists,
    answer: { status: 200, body: JSON.stringify({ deletedCount: 2 }) },
    call: () => send("DELETE", "/lists", { listIds: ["list-a", "list-b"] }),
  },
} as const;

async function seedTargets() {
  // A delete meets c-2 and order-b first, whether it reads rows by Item, in table order or newest
  // first, while a read in id order meets c-1 and order-a first.
  await db.insert(order).values([
    { id: "order-a", userId, title: "AmiAmi preorder", createdAt: new Date("2026-01-01") },
    { id: "order-b", userId, title: "HLJ preorder", createdAt: new Date("2026-01-02") },
  ]);
  for (const [id, itemId] of [
    ["c-2", "item-1"],
    ["c-1", "item-2"],
  ] as const) {
    await db
      .insert(collection)
      .values({ id, userId, itemId, orderId: "order-a", status: "Ordered" });
  }
  await db.insert(list).values([
    { id: "list-a", userId, title: "Shelf", position: 2 },
    { id: "list-b", userId, title: "Desk", position: 3 },
    { id: "list-z", userId, title: "Sold", position: 4 },
  ]);
}

async function seedMembers(members: readonly Member[]) {
  for (const [position, { id, listId, target }] of members.entries()) {
    await db.insert(listMember).values({ id, listId, userId, position, ...target });
  }
}

/** Holds one row until the first write waits for it and the second waits for the first, or is done. */
async function race(
  held: Parameters<typeof holding>,
  first: () => Promise<{ status: number; body: string }>,
  second: () => Promise<{ status: number; body: string }>,
) {
  const release = await holding(...held);
  const firstAnswer = first();
  await waitForLockWaits(1);
  let secondFinished = false;
  const secondAnswer = second().finally(() => {
    secondFinished = true;
  });
  await waitForLockWaits(2, () => secondFinished);
  await release();
  return { first: await firstAnswer, second: await secondAnswer };
}

const pairs = Object.entries(targetWrites).flatMap(([targetWrite, target]) =>
  Object.entries(listWrites).map(([listWrite, listRoute]) => ({
    targetWrite,
    listWrite,
    target,
    listRoute,
  })),
);

test.each(pairs)(
  "$targetWrite and $listWrite at once both finish",
  async ({ target, listRoute }) => {
    await seedTargets();
    const [t1, t2] = target.targets;
    await seedMembers(listRoute.layout(t1, t2));

    const { first, second } = await race(["list_member", "member-z"], target.call, () =>
      listRoute.call(target.targets),
    );
    expect({ first: first.status, second }).toEqual({ first: 200, second: listRoute.answer });
  },
);

test.each([
  {
    write: "a delete of a Collection Item",
    remove: () => send("DELETE", "/collection/c-1", {}),
  },
  {
    write: "a removal of an Order Item",
    remove: () => send("DELETE", "/orders/order-a/items/c-1", {}),
  },
])("$write and a delete of two Lists it is in at once both finish", async ({ remove }) => {
  await seedTargets();
  await seedMembers([
    { id: "member-q", listId: "list-b", target: c1 },
    { id: "member-z", listId: "list-z", target: c1 },
    { id: "member-p", listId: "list-a", target: c1 },
  ]);

  const { first, second } = await race(["list_member", "member-z"], remove, () =>
    send("DELETE", "/lists", { listIds: ["list-a", "list-b"] }),
  );
  expect({ first: first.status, second }).toEqual({
    first: 200,
    second: { status: 200, body: JSON.stringify({ deletedCount: 2 }) },
  });
});

const addTargets = (targets: { type: string; id: string }[]) =>
  send("PUT", "/lists/targets", { listIds: ["list-a"], targets });
const anItem = (id: string) => ({ type: "collectionItem", id });
const anOrder = (id: string) => ({ type: "order", id });

test.each([
  {
    write: "a delete of Collection Items",
    held: ["collection", "c-2"],
    remove: targetWrites["a delete of Collection Items"].call,
    targets: [anItem("c-2"), anItem("c-1")],
    answer: { status: 404, body: "List or selection not found" },
  },
  {
    write: "a removal of Order Items",
    held: ["collection", "c-2"],
    remove: targetWrites["a removal of Order Items"].call,
    targets: [anItem("c-2"), anItem("c-1")],
    answer: { status: 404, body: "List or selection not found" },
  },
  {
    write: "a delete of their Order, given its items in id order",
    held: ["collection", "c-1"],
    remove: targetWrites["a delete of their Order"].call,
    targets: [anItem("c-1"), anItem("c-2")],
    answer: { status: 200, body: JSON.stringify({ listIds: ["list-a"], addedCount: 2 }) },
  },
  {
    write: "a delete of an Order, given one of its items first",
    held: ["collection", "c-2"],
    remove: targetWrites["a delete of their Order"].call,
    targets: [anItem("c-2"), anOrder("order-a")],
    answer: { status: 404, body: "List or selection not found" },
  },
  {
    write: "a delete of Orders",
    held: ["order", "order-b"],
    remove: () => send("DELETE", "/orders", { orderIds: ["order-a", "order-b"] }),
    targets: [anOrder("order-b"), anOrder("order-a")],
    answer: { status: 404, body: "List or selection not found" },
  },
  {
    write: "a merge of Orders",
    held: ["order", "order-b"],
    remove: targetWrites["a merge of Orders"].call,
    targets: [anOrder("order-b"), anOrder("order-a")],
    answer: { status: 404, body: "List or selection not found" },
  },
] as const)(
  "$write and an add of those targets to a List at once both finish",
  async ({ held, remove, targets, answer }) => {
    await seedTargets();

    const { first, second } = await race([...held], remove, () => addTargets([...targets]));
    expect({ first: first.status, second }).toEqual({ first: 200, second: answer });
  },
);
