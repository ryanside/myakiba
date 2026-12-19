import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import { eq } from "drizzle-orm";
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
