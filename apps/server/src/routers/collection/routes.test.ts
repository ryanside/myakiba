import { beforeEach, expect, mock, test } from "bun:test";
import { Elysia, ElysiaCustomStatusResponse } from "elysia";
import { createRequestLogger, initLogger } from "evlog";
import { eq, sql } from "drizzle-orm";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import * as figureSchema from "@myakiba/db/schema/figure";
import type { CollectionItemEdit } from "@myakiba/contracts/collection/fields";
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
const { Collection } = await import("./module");
const { serve } = await import("@/domain/kernel");
const { Viewer } = await import("@/domain/viewer");
const app = new Elysia({ prefix: "/api" }).use(collectionRouter);

const userId = "user-1";
const viewer = Viewer.fromSession({ user: { id: userId } });
const createdAt = new Date("2026-01-05T10:20:30.456Z");
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const edit: CollectionItemEdit = {
  status: "Owned",
  count: 1,
  score: "0",
  price: 0,
  shop: "AmiAmi",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: "2026-02-01",
  shippingMethod: "EMS",
  tags: [],
  notes: "",
  releaseId: null,
  condition: "New",
};

beforeEach(async () => {
  await db.execute('TRUNCATE "user", item CASCADE');
  await db
    .insert(authSchema.user)
    .values({ id: userId, name: "Ryan", email: "r@example.com", username: "ryan" });
  await db
    .insert(item)
    .values({ id: "item-1", ownerId: userId, externalId: 186, title: "Nendoroid Hatsune Miku" });
  await db.insert(collection).values({
    id: "c-1",
    userId,
    itemId: "item-1",
    status: "Owned",
    collectionDate: "2026-01-04",
    createdAt,
    updatedAt: createdAt,
  });
});

async function addOtherUser() {
  await db
    .insert(authSchema.user)
    .values({ id: "user-2", name: "Aki", email: "a@example.com", username: "aki" });
  await db.insert(item).values({
    id: "item-aki",
    ownerId: "user-2",
    externalId: 186,
    title: "Nendoroid Hatsune Miku",
  });
}

/** An edit body as a client may send it, with release details the edit may refuse. */
type SentEdit = CollectionItemEdit & {
  readonly releaseDate?: string | null;
  readonly releasePrice?: number | null;
  readonly releaseCurrency?: string | null;
  readonly releaseBarcode?: string | null;
  readonly releaseType?: string | null;
};

const call = async (method: string, body?: SentEdit) => {
  const response = await app.handle(
    new Request("http://localhost/api/collection/c-1?today=2026-06-15", {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: body && JSON.stringify(body),
    }),
  );
  const json = response.headers.get("content-type")?.includes("json");
  return { status: response.status, body: json ? await response.json() : await response.text() };
};

test("an edit answers its row with ISO timestamp strings and YYYY-MM-DD dates", async () => {
  expect(await call("PUT", edit)).toMatchObject({
    status: 200,
    body: {
      update: {
        id: "c-1",
        collectionDate: "2026-02-01",
        createdAt: createdAt.toISOString(),
        updatedAt: expect.stringMatching(ISO),
      },
    },
  });
});

test("an edit that selects another Item's release answers 404 and leaves the Collection Item as it was", async () => {
  await db
    .insert(item)
    .values({ id: "item-2", ownerId: userId, externalId: 187, title: "Nendoroid Kagamine Rin" });
  await db.insert(item_release).values([
    {
      id: "00000000-0000-0000-0000-000000000001",
      itemId: "item-1",
      date: "2026-03-01",
      datePrecision: "day",
    },
    {
      id: "00000000-0000-0000-0000-000000000002",
      itemId: "item-2",
      date: "2026-04-01",
      datePrecision: "day",
    },
  ]);
  const own = { ...edit, releaseId: "00000000-0000-0000-0000-000000000001" };
  const foreign = { ...edit, notes: "foreign", releaseId: "00000000-0000-0000-0000-000000000002" };
  expect(await call("PUT", own)).toMatchObject({ status: 200 });
  const before = await db.select().from(collection);

  expect(await call("PUT", foreign)).toEqual({
    status: 404,
    body: "A chosen release is not a release of its item",
  });

  expect(await db.select().from(collection)).toEqual(before);
});

test.each([1.5, 0, -3, 1000])(
  "an edit with count %p answers 422 and leaves the Collection Item as it was",
  async (count) => {
    const before = await db.select().from(collection);

    expect(await call("PUT", { ...edit, count })).toMatchObject({ status: 422 });

    expect(await db.select().from(collection)).toEqual(before);
  },
);

test.each([
  "releaseDate",
  "releasePrice",
  "releaseCurrency",
  "releaseBarcode",
  "releaseType",
] as const)(
  "an edit that sends %s answers 422, since the edit chooses a release only by its id",
  async (field) => {
    const before = await db.select().from(collection);

    expect(await call("PUT", { ...edit, [field]: null })).toMatchObject({ status: 422 });

    expect(await db.select().from(collection)).toEqual(before);
  },
);

async function deletingRelease(releaseId: string) {
  const deleted = Promise.withResolvers<null>();
  const finish = Promise.withResolvers<null>();
  const deleting = db.transaction(async (tx) => {
    await tx.delete(item_release).where(eq(item_release.id, releaseId));
    deleted.resolve(null);
    await finish.promise;
  });
  await deleted.promise;
  return {
    commit: async () => {
      finish.resolve(null);
      await deleting;
    },
  };
}

async function waitForALockWait() {
  for (;;) {
    const [waiting] = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (waiting && waiting.count > 0) return;
    await Bun.sleep(10);
  }
}

test("an edit that selects a release an Item Refresh deletes meanwhile answers 404 and changes nothing", async () => {
  const release = "00000000-0000-0000-0000-000000000003";
  await db
    .insert(item_release)
    .values({ id: release, itemId: "item-1", date: "2026-03-01", datePrecision: "day" });
  const before = await db.select().from(collection);
  const refresh = await deletingRelease(release);

  const edited = call("PUT", { ...edit, releaseId: release });
  await waitForALockWait();
  await refresh.commit();

  expect(await edited).toEqual({
    status: 404,
    body: "A chosen release is not a release of its item",
  });
  expect(await db.select().from(collection)).toEqual(before);
});

const NEEDS_ORDER = { status: 409, body: "Only an Order Item can be Ordered or Shipped" };

async function addToOrder() {
  await db.insert(order).values({ id: "order-1", userId, title: "AmiAmi preorder" });
  await db.update(collection).set({ orderId: "order-1" }).where(eq(collection.id, "c-1"));
}

test.each([
  ["an Owned edit of a Collection Item outside an Order", "Owned", false],
  ["an Ordered edit of an Order Item", "Ordered", true],
  ["a Shipped edit of an Order Item", "Shipped", true],
] as const)("%s saves it", async (_, status, inOrder) => {
  if (inOrder) await addToOrder();

  expect(await call("PUT", { ...edit, status })).toMatchObject({
    status: 200,
    body: { update: { status } },
  });
});

test.each(["Ordered", "Shipped"] as const)(
  "an edit to %s of a Collection Item outside an Order answers 409 and leaves it as it was",
  async (status) => {
    const before = await db.select().from(collection);

    expect(await call("PUT", { ...edit, status })).toEqual(NEEDS_ORDER);

    expect(await db.select().from(collection)).toEqual(before);
  },
);

test("an edit to Shipped of an Order Item its Order drops meanwhile answers 409 and leaves it Owned", async () => {
  await addToOrder();
  const detached = Promise.withResolvers<null>();
  const commit = Promise.withResolvers<null>();
  const detaching = db.transaction(async (tx) => {
    await tx.update(collection).set({ orderId: null }).where(eq(collection.id, "c-1"));
    detached.resolve(null);
    await commit.promise;
  });
  await detached.promise;

  const edited = call("PUT", { ...edit, status: "Shipped" });
  await waitForALockWait();
  commit.resolve(null);
  await detaching;

  expect(await edited).toEqual(NEEDS_ORDER);
  expect(await db.select().from(collection)).toMatchObject([
    { id: "c-1", orderId: null, status: "Owned" },
  ]);
});

test("a delete answers its row with ISO timestamp strings", async () => {
  expect(await call("DELETE")).toMatchObject({
    status: 200,
    body: { deleted: { id: "c-1", createdAt: createdAt.toISOString() } },
  });
});

test("the edit and delete operations return strings, so Eden types them as strings", async () => {
  const caller = { viewer, log: createRequestLogger() };
  const updated = await serve(caller, Collection.update, {
    id: "c-1",
    edit,
    today: "2026-06-15",
  });
  const deleted = await serve(caller, Collection.remove, { id: "c-1" });
  if (updated instanceof ElysiaCustomStatusResponse || !updated.update) {
    throw new Error("expected the edit to succeed");
  }
  if (deleted instanceof ElysiaCustomStatusResponse)
    throw new Error("expected the delete to succeed");

  const rows: readonly { readonly createdAt: string; readonly updatedAt: string }[] = [
    updated.update,
    deleted.deleted,
  ];
  const timestamps = { createdAt: createdAt.toISOString(), updatedAt: expect.stringMatching(ISO) };
  expect(rows).toMatchObject([timestamps, timestamps]);
});

test.each([
  ["an own and another user's item", ["c-1", "c-other"]],
  ["only another user's item", ["c-other"]],
])("a bulk delete of %s answers 404 and deletes nothing", async (_, ids) => {
  await addOtherUser();
  await db
    .insert(collection)
    .values({ id: "c-other", userId: "user-2", itemId: "item-aki", status: "Ordered" });
  const readItems = () => db.select().from(collection).orderBy(collection.id);
  const before = await readItems();

  const response = await app.handle(
    new Request("http://localhost/api/collection", {
      method: "DELETE",
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    }),
  );

  expect({ status: response.status, body: await response.text() }).toEqual({
    status: 404,
    body: "Collection item(s) not found",
  });
  expect(await readItems()).toEqual(before);
});

const bulkDelete = async (ids: string[]) => {
  const response = await app.handle(
    new Request("http://localhost/api/collection", {
      method: "DELETE",
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify({ ids }),
    }),
  );
  return { status: response.status, body: await response.text() };
};

test("a bulk delete that repeats an own item deletes it once", async () => {
  expect(await bulkDelete(["c-1", "c-1"])).toEqual({
    status: 200,
    body: "Collection item(s) deleted successfully",
  });
  expect(await db.select().from(collection)).toEqual([]);
});

test("a bulk delete of an empty list answers 404 and deletes nothing", async () => {
  const before = await db.select().from(collection);

  expect(await bulkDelete([])).toEqual({ status: 404, body: "Collection item(s) not found" });
  expect(await db.select().from(collection)).toEqual(before);
});

const fill = async (ids: string[]) => {
  const response = await app.handle(
    new Request("http://localhost/api/collection/fill?today=2026-06-15", {
      method: "PUT",
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify({ ids, fill: { field: "notes", value: "Filled" } }),
    }),
  );
  return { status: response.status, body: await response.text() };
};

test.each([
  ["an own and another user's item", ["c-1", "c-other"]],
  ["only another user's item", ["c-other"]],
  ["an item deleted in another tab", ["c-1", "c-deleted"]],
  ["an empty list", []],
])("a fill of %s answers 404 and changes nothing", async (_, ids) => {
  await addOtherUser();
  await db
    .insert(collection)
    .values({ id: "c-other", userId: "user-2", itemId: "item-aki", status: "Ordered" });
  const readItems = () => db.select().from(collection).orderBy(collection.id);
  const before = await readItems();

  expect(await fill(ids)).toEqual({ status: 404, body: "Collection item(s) not found" });
  expect(await readItems()).toEqual(before);
});

test("a fill that repeats an own item fills it once", async () => {
  expect(await fill(["c-1", "c-1"])).toEqual({
    status: 200,
    body: "Collection items filled successfully",
  });
  expect(await db.select({ notes: collection.notes }).from(collection)).toEqual([
    { notes: "Filled" },
  ]);
});

test("a list by ids answers only the viewer's Collection Items among them", async () => {
  await addOtherUser();
  await db.insert(collection).values([
    { id: "c-2", userId, itemId: "item-1", status: "Owned" },
    { id: "c-3", userId, itemId: "item-1", status: "Owned" },
    { id: "c-other", userId: "user-2", itemId: "item-aki", status: "Owned" },
  ]);

  const response = await app.handle(
    new Request("http://localhost/api/collection?ids=c-1,c-3,c-other,c-missing", {
      headers: { "x-test-user": userId },
    }),
  );
  const body = z
    .object({ items: z.array(z.object({ id: z.string() })), totalCount: z.number() })
    .parse(await response.json());

  expect(response.status).toBe(200);
  expect(body.items.map((row) => row.id).toSorted()).toEqual(["c-1", "c-3"]);
  expect(body.totalCount).toBe(2);
});

test("a list by more than 100 ids answers 422", async () => {
  const ids = Array.from({ length: 101 }, (_, index) => `c-${index}`).join(",");
  const response = await app.handle(
    new Request(`http://localhost/api/collection?ids=${ids}`, {
      headers: { "x-test-user": userId },
    }),
  );
  expect(response.status).toBe(422);
});
