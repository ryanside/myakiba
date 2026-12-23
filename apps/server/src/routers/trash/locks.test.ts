import { describe, expect, test } from "bun:test";
import path from "node:path";
import { eq, isNull, notInArray, or, sql } from "drizzle-orm";
import * as z from "zod";
import { collection, item, order } from "@myakiba/db/schema/figure";
import { NOTHING_SKIPPED, RELEASE, trashApp } from "../../../test/trash";

const { db, send, remove, undo, restoreFromPage, stored, seed } = await trashApp();

const MFC_ID = 98_777;
const page = await Bun.file(
  path.join(import.meta.dir, "../../../../../packages/mfc/fixtures/item-98777.html"),
).text();

const FINISHED = [200, 404, 409];

const TABLES = ["trash", "list", "item", "order", "collection"] as const;
type Row = {
  readonly table: (typeof TABLES)[number] | "list_member" | "item_release";
  readonly id: string;
};

/** Every row one request may make another wait on. */
async function lockableRows(): Promise<Row[]> {
  const rows = await Promise.all(
    TABLES.map(async (table) => {
      const ids = await db.execute<{ id: string }>(
        sql`SELECT id::text AS id FROM ${sql.identifier(table)} ORDER BY id`,
      );
      return ids.map(({ id }) => ({ table, id }));
    }),
  );
  return rows.flat();
}

/** Trash ids differ each time the same rows are deleted, so a row is found by its place among them. */
async function lockableRow(index: number): Promise<Row> {
  const rows = await lockableRows();
  const row = rows[index];
  if (!row) throw new Error("each run deletes the same rows");
  return row;
}

async function holding({ table, id }: Row) {
  const locked = Promise.withResolvers<null>();
  const release = Promise.withResolvers<null>();
  const held = db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT id FROM ${sql.identifier(table)} WHERE id::text = ${id} FOR UPDATE`,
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

async function waitForLockWaits(count: number, finished: () => boolean) {
  while (!finished()) {
    const [waiting] = await db.execute<{ count: number }>(
      sql`SELECT count(*)::int AS count FROM pg_stat_activity
        WHERE wait_event_type = 'Lock' AND datname = current_database()`,
    );
    if (waiting && waiting.count >= count) return;
    await Bun.sleep(1);
  }
}

type Request = () => Promise<{ readonly status: number }>;

function start(request: Request) {
  let finished = false;
  const status = request().then((response) => {
    finished = true;
    return response.status;
  });
  return { status, finished: () => finished };
}

/** Runs both requests while another transaction holds one row, so that they meet partway through. */
async function meet(held: Row, first: Request, second: Request) {
  const release = await holding(held);
  const one = start(first);
  await waitForLockWaits(1, one.finished);
  const waitsBefore = one.finished() ? 0 : 1;
  const two = start(second);
  await waitForLockWaits(waitsBefore + 1, two.finished);
  await release();
  return Promise.all([one.status, two.status]);
}

const whereaboutsSchema = z.object({
  orders: z.array(z.string()),
  items: z.array(z.string()),
  lists: z.array(z.string()),
  strays: z.array(z.string()),
});
type Whereabouts = z.infer<typeof whereaboutsSchema>;

/** Every record, once for its table and once for Trash, and the items that break the Owned rule. */
async function whereabouts(): Promise<Whereabouts> {
  const [rows] = await db.execute(sql`SELECT
    ARRAY(SELECT id FROM "order"
      UNION ALL SELECT snapshot->'order'->>'id' FROM trash WHERE kind = 'order'
      ORDER BY 1) AS orders,
    ARRAY(SELECT id FROM collection
      UNION ALL SELECT jsonb_array_elements(snapshot->'items')->>'id' FROM trash WHERE kind = 'order'
      UNION ALL SELECT snapshot->'item'->>'id' FROM trash WHERE kind = 'collectionItem'
      ORDER BY 1) AS items,
    ARRAY(SELECT id FROM list
      UNION ALL SELECT snapshot->'list'->>'id' FROM trash WHERE kind = 'list'
      ORDER BY 1) AS lists,
    ARRAY(SELECT id FROM collection WHERE order_id IS NULL AND status <> 'Owned') AS strays`);
  return whereaboutsSchema.parse(rows);
}

const deletedRows = {
  "Order Items": () =>
    remove("/orders/items", { collectionIds: ["c-ordered", "c-owned", "c-2", "c-shipped"] }),
  "two Order Items": () => remove("/orders/items", { collectionIds: ["c-ordered", "c-owned"] }),
  "an Order": () => remove("/orders", { orderIds: ["order-1"] }),
  Lists: () => remove("/lists", { listIds: ["list-1", "list-2"] }),
  "List Members": () =>
    remove("/lists/list-1/members", { memberIds: ["m-item", "m-loose", "m-order", "m-ordered"] }),
};

function refresh() {
  const form = new FormData();
  form.set("page", new File([page], "page.html", { type: "text/html" }));
  return send("POST", `/item/${MFC_ID}/resync`, form);
}
const today = "today=2026-06-15";
const deleteOrders: Request = () => send("DELETE", "/orders", { orderIds: ["order-2", "order-1"] });
const deleteLists: Request = () => send("DELETE", "/lists", { listIds: ["list-2", "list-1"] });
const deleteItems: Request = () => send("DELETE", "/collection", { ids: ["c-owned", "c-loose"] });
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
const merge: Request = () =>
  send("POST", "/orders/merge", { orderIds: ["order-2", "order-1"], newOrder });
const moveList: Request = () =>
  send("PATCH", "/lists/order", { movedIds: ["list-1"], anchorId: "list-2", placement: "before" });
const moveMembers: Request = () =>
  send("PATCH", "/lists/list-2/members/order", {
    movedIds: ["m-other-order"],
    anchorId: null,
    placement: "before",
  });
const fillOrders: Request = () =>
  send("PUT", `/orders/fill?${today}`, {
    orderIds: ["order-2", "order-1"],
    fill: { field: "shop", value: "Mandarake" },
  });
const moveItems: Request = () =>
  send("PUT", "/orders/move-items", { targetOrderId: "order-2", collectionIds: ["c-owned"] });
const addToLists: Request = () =>
  send("PUT", "/lists/targets", {
    listIds: ["list-2", "list-1"],
    targets: [
      { type: "collectionItem", id: "c-loose" },
      { type: "order", id: "order-2" },
    ],
  });

const races: readonly (readonly [keyof typeof deletedRows, string, Request])[] = [
  ["Order Items", "a delete of their Orders", deleteOrders],
  ["Order Items", "a delete of an Owned one", deleteItems],
  ["Order Items", "a delete of their Lists", deleteLists],
  ["Order Items", "a fill of their Orders", fillOrders],
  ["Order Items", "an Item Refresh", refresh],
  ["an Order", "a delete of its Lists", deleteLists],
  ["an Order", "a delete of its Owned item", deleteItems],
  ["an Order", "a List Member move", moveMembers],
  ["an Order", "an Item Refresh", refresh],
  ["Lists", "a delete of its Orders", deleteOrders],
  ["Lists", "a delete of its Collection Items", deleteItems],
  ["Lists", "an Item Refresh", refresh],
  ["List Members", "a delete of its Orders", deleteOrders],
  ["List Members", "a delete of their List", deleteLists],
  ["List Members", "a List move", moveList],
  ["List Members", "an add to their List", addToLists],
  ["List Members", "an Item Refresh", refresh],
];

async function reset() {
  await seed();
  await db.update(item).set({ externalId: MFC_ID }).where(eq(item.id, "item-1"));
}

async function deletedBy(remover: () => ReturnType<typeof remove>) {
  await reset();
  const before = await whereabouts();
  const deleted = await remover();
  return { before, restore: () => undo(deleted) };
}

/** Every row a race may meet on, when nothing has been deleted yet. */
async function withNothingDeleted() {
  await reset();
  return lockableRows();
}

/** The Collection Items that are in none of these Orders. */
async function itemsOutside(orders: string[]) {
  const rows = await db
    .select({ id: collection.id })
    .from(collection)
    .where(or(isNull(collection.orderId), notInArray(collection.orderId, orders)))
    .orderBy(collection.id);
  return rows.map(({ id }) => id);
}

/** Races an Undo with the write once for each row they may meet on, starting each of them first. */
async function onEveryRow(
  remover: () => ReturnType<typeof remove>,
  write: Request,
  check: (before: Whereabouts, statuses: readonly [number, number]) => Promise<void>,
) {
  await deletedBy(remover);
  const { length } = await lockableRows();
  for (let index = 0; index < length; index += 1) {
    for (const undoFirst of [true, false]) {
      const { before, restore } = await deletedBy(remover);
      const held = await lockableRow(index);
      const [one, two] = undoFirst ? [restore, write] : [write, restore];
      const [first, second] = await meet(held, one, two);
      await check(before, undoFirst ? [first, second] : [second, first]);
    }
  }
}

describe("an Undo and another write at once both finish", () => {
  test.each(races)(
    "%s and %s, and no record is lost or doubled",
    async (deleted, _, write) => {
      await onEveryRow(deletedRows[deleted], write, async (before, [undone, written]) => {
        expect(await whereabouts()).toEqual(before);
        // Either may find what it names gone, but neither fails.
        expect(FINISHED).toContain(undone);
        expect(FINISHED).toContain(written);
      });
    },
    60_000,
  );

  test("an Order and a move of its Owned item, which stays where it was moved", async () => {
    await onEveryRow(deletedRows["an Order"], moveItems, async (before, statuses) => {
      expect(await whereabouts()).toEqual(before);
      expect(statuses).toEqual([200, 200]);
      expect(await itemsOutside(["order-2"])).not.toContain("c-owned");
    });
  }, 60_000);

  test("Order Items and an Order Merge, and every item is in the merged Order", async () => {
    await onEveryRow(deletedRows["two Order Items"], merge, async (before, statuses) => {
      expect(statuses).toEqual([200, 200]);
      const { orders, ...rest } = await whereabouts();
      expect({ ...rest, orders: before.orders }).toEqual(before);
      expect(orders).toHaveLength(1);
      expect(await itemsOutside(orders)).toEqual(["c-loose"]);
    });
  }, 60_000);

  test("a removal and an Order Merge, and an Undo then puts every item in the merged Order", async () => {
    const removal = { batchId: "" };
    for (const held of await withNothingDeleted()) {
      for (const removalFirst of [true, false]) {
        await withNothingDeleted();
        const removing: Request = async () => {
          const deleted = await deletedRows["two Order Items"]();
          removal.batchId = deleted.batchId;
          return { status: 200 };
        };
        const pair = removalFirst ? ([removing, merge] as const) : ([merge, removing] as const);
        expect(await meet(held, ...pair)).toEqual([200, 200]);
        expect(await undo(removal)).toMatchObject({ status: 200 });
        const { orders } = await whereabouts();
        expect(orders).toHaveLength(1);
        expect(await itemsOutside(orders)).toEqual(["c-loose"]);
      }
    }
  }, 60_000);

  test("a removal, an Order Merge that waited for it and an Undo of it all finish", async () => {
    await reset();
    const holdRemoval = await holding({ table: "list_member", id: "m-ordered" });
    const holdMerge = await holding({ table: "list_member", id: "m-order" });
    const removal = remove("/orders/order-1/items/c-ordered");
    await waitForLockWaits(1, () => false);
    const merged = start(merge);
    await waitForLockWaits(2, () => false);
    await holdRemoval();
    // The merge now holds the Orders the removed item goes back into.
    const undone = start(async () => undo(await removal));
    await removal;
    await waitForLockWaits(2, undone.finished);
    await holdMerge();

    expect(await Promise.all([merged.status, undone.status])).toEqual([200, 200]);
    const { orders } = await whereabouts();
    expect(await itemsOutside(orders)).toEqual(["c-loose"]);
  });

  test("an Item Refresh that waited for a deleted Order, and a fill of it once an Undo brings it back", async () => {
    await reset();
    // Of order-1's items only the Owned one is of the refreshed Item, so the Undo needs no lock on
    // that Item, and the Release Date is one the refresh moves.
    await db
      .update(collection)
      .set({ itemId: "item-2", releaseId: null })
      .where(eq(collection.id, "c-ordered"));
    await db
      .update(collection)
      .set({ itemId: "item-1", releaseId: RELEASE })
      .where(eq(collection.id, "c-owned"));
    await db.update(collection).set({ itemId: "item-1" }).where(eq(collection.id, "c-2"));
    await db.update(order).set({ releaseDate: "2000-01-01" }).where(eq(order.id, "order-1"));
    const holdRefreshedItems = await holding({ table: "item_release", id: RELEASE });
    const holdRefreshedOrders = await holding({ table: "order", id: "order-2" });
    const holdDelete = await holding({ table: "list_member", id: "m-order" });
    const deleting = oneOrder();
    await waitForLockWaits(1, () => false);
    const refreshed = start(refresh);
    await waitForLockWaits(2, () => false);
    await holdDelete();
    // The refresh looked while order-1 was there, and waits for order-2 once it is gone.
    expect(await undo(await deleting)).toMatchObject({ status: 200 });
    await holdRefreshedOrders();
    await waitForLockWaits(1, refreshed.finished);
    const filled = start(fillOrders);
    await waitForLockWaits(2, filled.finished);
    await holdRefreshedItems();

    expect(await Promise.all([refreshed.status, filled.status])).toEqual([200, 200]);
  }, 20_000);

  test("two Undos of one delete, and only one of them restores", async () => {
    for (const deleted of ["Order Items", "an Order", "Lists", "List Members"] as const) {
      await deletedBy(deletedRows[deleted]);
      const { length } = await lockableRows();
      for (let index = 0; index < length; index += 1) {
        const { before, restore } = await deletedBy(deletedRows[deleted]);
        const held = await lockableRow(index);
        const statuses = await meet(held, restore, restore);
        expect(statuses.toSorted()).toEqual([200, 404]);
        expect(await whereabouts()).toEqual(before);
      }
    }
  }, 60_000);
});

const bothItems = ["c-2", "c-ordered"];
const oneItem = () => remove("/orders/order-1/items/c-ordered");
const oneOrder = () => remove("/orders", { orderIds: ["order-1"] });
const oneList = () => remove("/lists", { listIds: ["list-1"] });
const item2: Row = { table: "collection", id: "c-2" };
const order2: Row = { table: "order", id: "order-2" };

/** Each names one record in Trash and one it finds, and the row it waits for once it has looked. */
const staleWrites: readonly (readonly [string, () => ReturnType<typeof remove>, Row, Request])[] = [
  ["an Order Merge", oneOrder, item2, merge],
  [
    "a split",
    oneItem,
    item2,
    () => send("POST", "/orders/split", { collectionIds: bothItems, newOrder }),
  ],
  [
    "a move",
    oneItem,
    item2,
    () => send("PUT", "/orders/move-items", { targetOrderId: "order-2", collectionIds: bothItems }),
  ],
  ["an Orders fill", oneOrder, order2, fillOrders],
  [
    "a Collection Items fill",
    oneItem,
    item2,
    () =>
      send("PUT", `/collection/fill?${today}`, {
        ids: bothItems,
        fill: { field: "shop", value: "Mandarake" },
      }),
  ],
  ["a delete of Orders", oneOrder, order2, deleteOrders],
  [
    "a delete of Collection Items",
    oneItem,
    item2,
    () => send("DELETE", "/collection", { ids: bothItems }),
  ],
  [
    "a removal of Order Items",
    oneItem,
    item2,
    () => send("DELETE", "/orders/items", { collectionIds: bothItems }),
  ],
  ["a delete of Lists", oneList, { table: "list", id: "list-2" }, deleteLists],
  [
    "a removal of List Members",
    () => remove("/lists/list-1/members", { memberIds: ["m-item"] }),
    { table: "list_member", id: "m-loose" },
    () => send("DELETE", "/lists/list-1/members", { memberIds: ["m-item", "m-loose"] }),
  ],
  ["an add to Lists", oneList, { table: "list", id: "list-2" }, addToLists],
  [
    "an Add Page commit",
    oneList,
    order2,
    () =>
      send("POST", "/add/commit", {
        commitId: crypto.randomUUID(),
        rows: [{ itemId: "item-4", price: null }],
        ownership: { kind: "order", order: { kind: "existing", orderId: "order-2" } },
        wishlist: false,
        listIds: ["list-1", "list-2"],
      }),
  ],
];

describe("a write acts only on the rows it locked, also when an Undo brings one back meanwhile", () => {
  test.each(staleWrites)("%s answers 404 and writes nothing", async (_, remover, held, write) => {
    await reset();
    const before = await stored();
    const deleted = await remover();

    const [written, undone] = await meet(held, write, () => undo(deleted));

    expect({ written, undone }).toEqual({ written: 404, undone: 200 });
    expect(await stored()).toEqual(before);
  });

  test("a shop rename leaves an Order that came back after it looked", async () => {
    await reset();
    await db.update(collection).set({ shop: "AmiAmi" }).where(eq(collection.id, "c-loose"));
    const { orders } = await stored();
    const deleted = await oneOrder();
    const release = await holding({ table: "collection", id: "c-loose" });
    const renamed = send("POST", "/vocabulary/shops/rename", { from: ["AmiAmi"], to: "Amiami JP" });
    await waitForLockWaits(1, () => false);
    await undo(deleted);
    await release();

    expect(await renamed).toEqual({ status: 200, body: { collectionItems: 1, orders: 0 } });
    expect(await stored()).toMatchObject({ orders });
  });
});

describe("the later of two deletes is the one that waited for the other", () => {
  test("an Owned item moved into an Order goes back into it, though that delete began first", async () => {
    await reset();
    const release = await holding(order2);
    const moved = start(moveItems);
    await waitForLockWaits(1, () => false);
    const second = start(() => send("DELETE", "/orders", { orderIds: ["order-2"] }));
    await waitForLockWaits(2, () => false);
    await oneOrder();
    await release();
    expect(await Promise.all([moved.status, second.status])).toEqual([200, 200]);

    await restoreFromPage("AmiAmi preorder", "HLJ preorder");

    expect(await itemsOutside(["order-2"])).not.toContain("c-owned");
  });

  test("an Owned item its Order let go of while the delete of it waited comes back whole", async () => {
    await reset();
    const before = await stored();
    const release = await holding({ table: "collection", id: "c-loose" });
    const items = start(() => send("DELETE", "/collection", { ids: ["c-loose", "c-owned"] }));
    await waitForLockWaits(1, () => false);
    await oneOrder();
    await release();
    expect(await items.status).toBe(200);

    expect(await restoreFromPage("AmiAmi preorder", "Rin", "Asuka")).toMatchObject({
      status: 200,
      body: { restored: 3, skipped: NOTHING_SKIPPED },
    });
    expect(await stored()).toEqual(before);
  });
});
