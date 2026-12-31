import { describe, expect, test } from "bun:test";
import { eq, isNull, notInArray, or } from "drizzle-orm";
import { collection, order, trash } from "@myakiba/db/schema/figure";
import type { Request, Row } from "../../../test/locks";
import {
  db,
  send,
  remove,
  undo,
  restoreFromPage,
  stored,
  removedListMembers,
  meet,
  whereabouts,
  deletedRows,
  refresh,
  today,
  deleteOrders,
  deleteLists,
  merge,
  moveItems,
  fillOrders,
  addToLists,
  holding,
  start,
  reset,
  deletedBy,
  onEveryRow,
  lockableRows,
  lockableRow,
} from "../../../test/locks";
import { waitForLockWaits } from "../../../test/lock-waits";
import { NOTHING_SKIPPED, RELEASE, newOrder } from "../../../test/trash";

async function withNothingDeleted() {
  await reset();
  return lockableRows();
}

async function itemsOutside(orders: string[]) {
  const rows = await db
    .select({ id: collection.id })
    .from(collection)
    .where(or(isNull(collection.orderId), notInArray(collection.orderId, orders)))
    .orderBy(collection.id);
  return rows.map(({ id }) => id);
}

describe("an Undo and another write at once both finish", () => {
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
    await waitForLockWaits(1);
    const merged = start(merge);
    await waitForLockWaits(2);
    await holdRemoval();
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
    await waitForLockWaits(1);
    const refreshed = start(refresh);
    await waitForLockWaits(2);
    await holdDelete();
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
    await waitForLockWaits(1);
    await undo(deleted);
    await release();

    expect(await renamed).toEqual({ status: 200, body: { collectionItems: 1, orders: 0 } });
    expect(await stored()).toMatchObject({ orders });
  });
});

test("a delete past the cap leaves a removal whole while another write holds one row of it", async () => {
  await reset();
  const before = await stored();
  const removal = await deletedRows["two Order Items"]();
  await removedListMembers(50_000);
  const [row] = await db.select({ id: trash.id }).from(trash).where(eq(trash.title, "Rin"));
  if (!row) throw new Error("the removal of Rin wrote no Trash row");
  const release = await holding({ table: "trash", id: row.id });

  const loose = await remove("/collection", { ids: ["c-loose"] });
  await release();

  expect(await undo(removal)).toMatchObject({ status: 200, body: { restored: 2, left: [] } });
  expect(await undo(loose)).toMatchObject({ status: 200 });
  expect(await stored()).toEqual(before);
});

describe("the later of two deletes is the one that waited for the other", () => {
  test("an Owned item moved into an Order goes back into it, though that delete began first", async () => {
    await reset();
    const release = await holding(order2);
    const moved = start(moveItems);
    await waitForLockWaits(1);
    const second = start(() => send("DELETE", "/orders", { orderIds: ["order-2"] }));
    await waitForLockWaits(2);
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
    await waitForLockWaits(1);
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
