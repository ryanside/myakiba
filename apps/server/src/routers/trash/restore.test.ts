import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { eq, isNotNull, sql } from "drizzle-orm";
import {
  collection,
  item,
  item_release,
  listMember,
  order,
  trash,
} from "@myakiba/db/schema/figure";
import * as z from "zod";
import { ALICE, BOB, NOTHING_SKIPPED, RELEASE, newOrder, trashApp } from "../../../test/trash";

const {
  db,
  send,
  remove,
  undo,
  inTrash,
  restoreFromPage,
  stored,
  trashCount,
  removedListMembers,
  seed,
} = await trashApp();
const { moveToTrash } = await import("../../lib/trash/trash");

beforeEach(seed);

const allBack = (restored: number) => ({
  status: 200,
  body: { restored, left: [], missing: 0, skipped: NOTHING_SKIPPED },
});
const without = (skipped: Partial<typeof NOTHING_SKIPPED>, restored = 1) => ({
  status: 200,
  body: { restored, left: [], missing: 0, skipped: { ...NOTHING_SKIPPED, ...skipped } },
});
const NOT_IN_TRASH = { status: 404, body: "This is no longer in Trash" };
const ORDER_GONE = { status: 409, body: "Its order is gone. Restore the order first." };
const RECORD_GONE = {
  status: 409,
  body: "What you removed was deleted too. Restore that first.",
};

const LATER_ID = "b0000000-0000-4000-8000-000000000001";

const placeOf = async (id: string) => {
  const [row] = await db
    .select({ orderId: collection.orderId, status: collection.status })
    .from(collection)
    .where(eq(collection.id, id));
  return row;
};
const memberIds = async (listId: string) => {
  const rows = await db
    .select({ id: listMember.id })
    .from(listMember)
    .where(eq(listMember.listId, listId))
    .orderBy(listMember.position, listMember.id);
  return rows.map(({ id }) => id);
};
const move = (targetOrderId: string, ...collectionIds: string[]) =>
  send("PUT", "/orders/move-items", { targetOrderId, collectionIds });

const deletes = [
  ["an Order", "/orders", { orderIds: ["order-1"] }, 1, 1],
  ["an Ordered Order Item", "/orders/order-1/items/c-ordered", undefined, 1, 1],
  ["an Owned Order Item", "/orders/order-1/items/c-owned", undefined, 1, 1],
  [
    "Ordered, Shipped and Owned Order Items",
    "/orders/items",
    { collectionIds: ["c-owned", "c-2", "c-shipped", "c-ordered"] },
    4,
    4,
  ],
  ["Collection Items", "/collection", { ids: ["c-loose", "c-owned", "c-ordered"] }, 3, 3],
  ["a List", "/lists", { listIds: ["list-1"] }, 1, 1],
  [
    "three List Members",
    "/lists/list-1/members",
    { memberIds: ["m-order", "m-item", "m-ordered"] },
    3,
    1,
  ],
] as const;

describe("undoing a delete puts every row back exactly as it was", () => {
  test.each(deletes)("%s", async (_, path, body, count, rows) => {
    const before = await stored();

    const deleted = await remove(path, body);
    expect(deleted.count).toBe(count);
    expect(await stored()).not.toEqual(before);

    expect(await undo(deleted)).toEqual(allBack(rows));
    expect(await stored()).toEqual(before);
    expect(await trashCount()).toBe(0);
  });

  test("an answer names a single record and counts only what the Trash page shows", async () => {
    const orderItem = await remove("/orders/order-1/items/c-ordered");
    const ownedItem = await remove("/orders/order-1/items/c-owned");
    const members = await remove("/lists/list-1/members", { memberIds: ["m-order", "m-item"] });
    const orders = await remove("/orders", { orderIds: ["order-1", "order-2"] });

    expect([orderItem, ownedItem, members, orders]).toMatchObject([
      { count: 1, trashed: 1, title: "Miku" },
      { count: 1, trashed: 0, title: "Rin" },
      { count: 2, trashed: 0, title: "Favorites" },
      { count: 2, trashed: 2, title: null },
    ]);
  });

  test("restoring from the Trash page does the same", async () => {
    const before = await stored();
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-loose"] });
    await remove("/lists", { listIds: ["list-1"] });

    expect(await restoreFromPage("AmiAmi preorder", "Asuka", "Favorites")).toEqual(allBack(3));

    expect(await stored()).toEqual(before);
  });

  test("a second Undo answers 404 and changes nothing", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await undo(deleted);
    const before = await stored();

    expect(await undo(deleted)).toEqual(NOT_IN_TRASH);
    expect(await stored()).toEqual(before);
  });

  test("restoring a row still in Trash with one another tab restored counts the missing one", async () => {
    await remove("/orders", { orderIds: ["order-2"] });
    await remove("/collection", { ids: ["c-loose"] });
    const ids = [await inTrash("HLJ preorder"), await inTrash("Asuka")];
    await send("POST", "/trash/restore", { ids: ids.slice(0, 1) });

    expect(await send("POST", "/trash/restore", { ids })).toEqual({
      status: 200,
      body: { restored: 1, left: [], missing: 1, skipped: NOTHING_SKIPPED },
    });
  });
});

describe("a delete whose Trash row cannot be written deletes nothing", () => {
  test.each(deletes)("%s", async (_, path, body) => {
    await db.execute(sql`ALTER TABLE trash ADD CONSTRAINT refuse_all CHECK (false) NOT VALID`);
    try {
      const before = await stored();
      const { status } = await send("DELETE", path, body);
      expect(status).toBe(500);
      expect(await stored()).toEqual(before);
    } finally {
      await db.execute(sql`ALTER TABLE trash DROP CONSTRAINT refuse_all`);
    }
  });
});

describe("what changed since the delete stays, and the answer says what did not come back", () => {
  test("a detached item now in another Order stays there", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await move("order-2", "c-owned");

    expect(await undo(deleted)).toEqual(without({ itemsInAnotherOrder: 1 }));

    expect(await placeOf("c-owned")).toEqual({ orderId: "order-2", status: "Owned" });
    expect(await placeOf("c-ordered")).toEqual({ orderId: "order-1", status: "Ordered" });
  });

  test("a removed Owned item now in another Order stays there", async () => {
    const deleted = await remove("/orders/order-1/items/c-owned");
    await move("order-2", "c-owned");

    expect(await undo(deleted)).toEqual(without({ itemsInAnotherOrder: 1 }));
    expect(await placeOf("c-owned")).toEqual({ orderId: "order-2", status: "Owned" });
  });

  test("a detached item edited since rejoins its Order with the edit", async () => {
    const deleted = await remove("/orders/order-1/items/c-owned");
    await db.update(collection).set({ notes: "Shelf 2" }).where(eq(collection.id, "c-owned"));

    expect(await undo(deleted)).toEqual(allBack(1));

    const [row] = await db.select().from(collection).where(eq(collection.id, "c-owned"));
    expect(row).toMatchObject({ orderId: "order-1", notes: "Shelf 2" });
  });

  test("a detached item put back by hand is not counted as skipped", async () => {
    const deleted = await remove("/orders/order-1/items/c-owned");
    await move("order-1", "c-owned");

    expect(await undo(deleted)).toEqual(allBack(1));
    expect(await placeOf("c-owned")).toEqual({ orderId: "order-1", status: "Owned" });
  });

  test("a detached item deleted since is skipped, and its own Trash row restores it", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    const removed = await remove("/collection", { ids: ["c-owned"] });

    expect(await undo(deleted)).toEqual(without({ itemsGone: 1 }));
    expect(await placeOf("c-owned")).toBeUndefined();

    expect(await undo(removed)).toEqual(allBack(1));
    expect(await placeOf("c-owned")).toEqual({ orderId: null, status: "Owned" });
  });

  test("a detached item deleted since rejoins its Order when both are restored together", async () => {
    const before = await stored();
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-owned"] });

    expect(await restoreFromPage("AmiAmi preorder", "Rin")).toEqual(allBack(2));
    expect(await stored()).toEqual(before);
  });

  test("an Owned item that was in two deleted Orders goes back into the later one", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await move("order-2", "c-owned");
    await remove("/orders", { orderIds: ["order-2"] });

    expect(await restoreFromPage("AmiAmi preorder", "HLJ preorder")).toEqual(
      without({ itemsInAnotherOrder: 1 }, 2),
    );
    expect(await placeOf("c-owned")).toEqual({ orderId: "order-2", status: "Owned" });
  });

  test("the later Order wins also when both were deleted in one millisecond", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await move("order-2", "c-owned");
    await remove("/orders", { orderIds: ["order-2"] });
    await db.execute(sql`UPDATE trash SET
      id = CASE title WHEN 'AmiAmi preorder' THEN ${RELEASE}::uuid ELSE ${LATER_ID}::uuid END,
      deleted_at = date_trunc('milliseconds', now()::timestamp)
        + CASE title WHEN 'AmiAmi preorder' THEN interval '1 us' ELSE interval '2 us' END`);

    await restoreFromPage("AmiAmi preorder", "HLJ preorder");

    expect(await placeOf("c-owned")).toEqual({ orderId: "order-2", status: "Owned" });
  });

  test("what comes back does not depend on which row is the newer one", async () => {
    const before = await stored();
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-owned"] });
    await db
      .update(trash)
      .set({ deletedAt: sql`now() - interval '1 day'` })
      .where(eq(trash.kind, "collectionItem"));

    expect(await restoreFromPage("AmiAmi preorder", "Rin")).toEqual(allBack(2));
    expect(await stored()).toEqual(before);
  });

  test("an Owned item whose Order is gone comes back outside any Order", async () => {
    const removed = await remove("/collection", { ids: ["c-owned"] });
    await remove("/orders", { orderIds: ["order-1"] });

    expect(await undo(removed)).toEqual(without({ ordersGone: 1 }));
    expect(await placeOf("c-owned")).toEqual({ orderId: null, status: "Owned" });
  });

  test("an Owned item whose Order is gone rejoins an earlier one restored with it", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await move("order-2", "c-owned");
    await remove("/collection", { ids: ["c-owned"] });
    await remove("/orders", { orderIds: ["order-2"] });

    expect(await restoreFromPage("Rin", "AmiAmi preorder")).toEqual(allBack(2));
    expect(await placeOf("c-owned")).toEqual({ orderId: "order-1", status: "Owned" });
  });

  describe.each([
    ["an Ordered item", "c-ordered", "Miku"],
    ["a Shipped item", "c-shipped", "Saber"],
  ])("%s whose Order is gone", (_, id, title) => {
    test("waits in Trash until its Order is back", async () => {
      const before = await stored();
      const removed = await remove(`/orders/order-1/items/${id}`);
      const wholeOrder = await remove("/orders", { orderIds: ["order-1"] });

      expect(await undo(removed)).toEqual(ORDER_GONE);
      expect(await placeOf(id)).toBeUndefined();

      expect(await undo(wholeOrder)).toEqual(allBack(1));
      expect(await undo(removed)).toEqual(allBack(1));
      expect(await stored()).toEqual(before);
    });

    test("comes back together with its Order", async () => {
      const before = await stored();
      await remove(`/orders/order-1/items/${id}`);
      await remove("/orders", { orderIds: ["order-1"] });

      expect(await restoreFromPage(title, "AmiAmi preorder")).toEqual(allBack(2));
      expect(await stored()).toEqual(before);
    });
  });

  test("a removed Owned item whose Order is gone waits for its Order too", async () => {
    const before = await stored();
    const removed = await remove("/orders/order-1/items/c-owned");
    const wholeOrder = await remove("/orders", { orderIds: ["order-1"] });

    expect(await undo(removed)).toEqual(ORDER_GONE);
    await undo(wholeOrder);
    expect(await undo(removed)).toEqual(allBack(1));
    expect(await stored()).toEqual(before);
  });

  test("a removed Owned item deleted since keeps its Undo until the item is back", async () => {
    const before = await stored();
    const removed = await remove("/orders/order-1/items/c-owned");
    const deleted = await remove("/collection", { ids: ["c-owned"] });

    expect(await undo(removed)).toEqual(RECORD_GONE);

    expect(await undo(deleted)).toEqual(allBack(1));
    expect(await undo(removed)).toEqual(allBack(1));
    expect(await stored()).toEqual(before);
  });

  test("a removal of two Owned items, one deleted since, brings back the other and keeps the first", async () => {
    await db.update(collection).set({ status: "Owned" }).where(eq(collection.id, "c-2"));
    const removed = await remove("/orders/items", { collectionIds: ["c-owned", "c-2"] });
    const deleted = await remove("/collection", { ids: ["c-owned"] });

    expect(await undo(removed)).toMatchObject({
      status: 200,
      body: { restored: 1, left: [{ title: "Rin", reason: "recordGone" }] },
    });
    expect(await placeOf("c-2")).toEqual({ orderId: "order-2", status: "Owned" });

    await undo(deleted);
    expect(await undo(removed)).toEqual(allBack(1));
    expect(await placeOf("c-owned")).toEqual({ orderId: "order-1", status: "Owned" });
  });

  test("a restore that can bring back only some rows leaves the others in Trash and names them", async () => {
    await remove("/orders/order-1/items/c-ordered");
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-loose"] });
    const id = await inTrash("Miku");

    expect(await restoreFromPage("Miku", "Asuka")).toEqual({
      status: 200,
      body: {
        restored: 1,
        left: [{ id, title: "Miku", reason: "orderGone" }],
        missing: 0,
        skipped: NOTHING_SKIPPED,
      },
    });
    expect(await inTrash("Miku")).toBe(id);
  });

  test("an item whose Selected Item Release is gone comes back with none", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await db.delete(item_release).where(eq(item_release.id, RELEASE));

    expect(await undo(deleted)).toEqual(without({ releasesGone: 1 }));

    const [row] = await db.select().from(collection).where(eq(collection.id, "c-ordered"));
    expect(row).toMatchObject({ orderId: "order-1", releaseId: null, price: 1_500_000 });
  });

  test("an item whose Item is gone stays in Trash, and an Order comes back without it", async () => {
    const loose = await remove("/collection", { ids: ["c-loose"] });
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await db.delete(item).where(eq(item.id, "item-4"));
    await db.delete(item).where(eq(item.id, "item-1"));

    expect(await undo(loose)).toEqual({
      status: 409,
      body: "Its item is no longer in your item database.",
    });
    expect(await undo(deleted)).toEqual(without({ itemsGone: 1, listPlaces: 1 }));
    expect(await placeOf("c-ordered")).toBeUndefined();
    expect(await placeOf("c-shipped")).toEqual({ orderId: "order-1", status: "Shipped" });
    expect(await inTrash("Asuka")).toBeString();
  });

  test("an Order whose items' Items are all gone comes back empty", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-2"] });
    await db.delete(item).where(eq(item.id, "item-2"));

    expect(await undo(deleted)).toEqual(without({ itemsGone: 1 }));
    expect(await send("GET", "/orders/order-2")).toMatchObject({
      status: 200,
      body: { title: "HLJ preorder", itemCount: 0 },
    });
    expect(await memberIds("list-2")).toEqual(["m-order-2nd", "m-owned", "m-other-order"]);
  });

  test("a place in a List that is gone is skipped", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await remove("/lists", { listIds: ["list-1"] });

    expect(await undo(deleted)).toEqual(without({ listPlaces: 2 }));
    expect(await memberIds("list-2")).toEqual(["m-order-2nd", "m-owned", "m-other-order"]);
  });

  test("an Order and a List it was in, both deleted, come back whole when undone in reverse", async () => {
    const before = await stored();
    const order1 = await remove("/orders", { orderIds: ["order-1"] });
    const list1 = await remove("/lists", { listIds: ["list-1"] });

    expect(await undo(list1)).toEqual(allBack(1));
    expect(await undo(order1)).toEqual(allBack(1));
    expect(await stored()).toEqual(before);
  });

  test("an Order deleted before a List it was in loses that place when it comes back first", async () => {
    const order1 = await remove("/orders", { orderIds: ["order-1"] });
    const list1 = await remove("/lists", { listIds: ["list-1"] });

    expect(await undo(order1)).toEqual(without({ listPlaces: 2 }));
    expect(await undo(list1)).toEqual(allBack(1));
    expect(await memberIds("list-1")).toEqual(["m-item", "m-loose"]);
  });

  test("a List whose Order and Collection Item are gone comes back without those places", async () => {
    const list1 = await remove("/lists", { listIds: ["list-1"] });
    await remove("/orders", { orderIds: ["order-1"] });

    expect(await undo(list1)).toEqual(without({ listPlaces: 2 }));
    expect(await memberIds("list-1")).toEqual(["m-item", "m-loose"]);
  });

  test("List Members whose List is gone wait in Trash until it is back", async () => {
    const before = await stored();
    const members = await remove("/lists/list-1/members", { memberIds: ["m-item", "m-order"] });
    const list1 = await remove("/lists", { listIds: ["list-1"] });

    expect(await undo(members)).toEqual({
      status: 409,
      body: "Its list is gone. Restore the list first.",
    });
    await undo(list1);
    expect(await undo(members)).toEqual(allBack(1));
    expect(await stored()).toEqual(before);
  });

  test("List Members whose records were all deleted since keep their Undo until one is back", async () => {
    const before = await stored();
    const members = await remove("/lists/list-1/members", { memberIds: ["m-order", "m-ordered"] });
    const order1 = await remove("/orders", { orderIds: ["order-1"] });

    expect(await undo(members)).toEqual(RECORD_GONE);

    expect(await undo(order1)).toEqual(allBack(1));
    expect(await undo(members)).toEqual(allBack(1));
    expect(await stored()).toEqual(before);
  });

  test("a List Member added again since keeps its newer place", async () => {
    const deleted = await remove("/lists/list-1/members", { memberIds: ["m-item", "m-order"] });
    await send("PUT", "/lists/targets", {
      listIds: ["list-1"],
      targets: [{ type: "item", id: "item-1" }],
    });

    expect(await undo(deleted)).toEqual(allBack(1));

    const items = await db.select().from(listMember).where(eq(listMember.itemId, "item-1"));
    expect(items).toMatchObject([{ position: 6 }]);
    expect(await memberIds("list-1")).toContain("m-order");
  });

  test("a List place taken since is shared", async () => {
    const deleted = await remove("/lists/list-1/members", { memberIds: ["m-item"] });
    await db.update(listMember).set({ position: 0 }).where(eq(listMember.id, "m-loose"));

    expect(await undo(deleted)).toEqual(allBack(1));
    expect(await memberIds("list-1")).toEqual(["m-item", "m-loose", "m-ordered", "m-order"]);
  });
});

describe("a restored row is where it was in Manual", () => {
  const idsAt = async (path: string) => {
    const { body } = await send("GET", path);
    return z.object({ ids: z.array(z.string()) }).parse(body).ids;
  };
  const orders = () => idsAt("/orders/ids");
  const itemsOf = (orderId: string) => idsAt(`/orders/${orderId}/items/ids`);
  const shippedCards = async () => {
    const { body } = await send("GET", "/dashboard");
    const cards = z.array(z.object({ orderId: z.string(), status: z.string() }));
    const board = z.object({ orders: cards }).parse(body);
    return board.orders.flatMap((card) => (card.status === "Shipped" ? [card.orderId] : []));
  };
  const place = (path: string, movedIds: string[], anchorId: string | null, placement: string) =>
    send("PUT", path, { movedIds, anchorId, placement });

  test("on every list that has an order of its own, by Undo and from the Trash page", async () => {
    await place("/orders/order", ["order-1"], "order-2", "after");
    await place("/collection/order", ["c-owned"], "c-loose", "after");
    await place("/orders/order-1/items/order", ["c-shipped"], "c-ordered", "before");
    const lists = async () => ({
      orders: await orders(),
      collection: await idsAt("/collection/ids"),
      items: await itemsOf("order-1"),
    });
    const before = await lists();
    expect(before).toEqual({
      orders: ["order-2", "order-1"],
      collection: ["c-loose", "c-owned"],
      items: ["c-owned", "c-shipped", "c-ordered"],
    });

    expect(await undo(await remove("/orders", { orderIds: ["order-1"] }))).toEqual(allBack(1));
    expect(await lists()).toEqual(before);

    await remove("/collection", { ids: ["c-loose"] });
    await remove("/orders/order-1/items/c-shipped");
    await remove("/orders", { orderIds: ["order-1"] });
    await restoreFromPage("AmiAmi preorder");
    await restoreFromPage("Saber", "Asuka");
    expect(await lists()).toEqual(before);
  });

  test("a card dropped by hand on the Dashboard board is where it was dropped", async () => {
    await db.insert(order).values(
      ["2026-01-05", "2026-01-04", "2026-01-03"].map((shippingDate, index) => ({
        id: `shipped-${index}`,
        userId: ALICE,
        title: `Shipped ${index}`,
        status: "Shipped" as const,
        shippingDate,
      })),
    );
    expect(await shippedCards()).toEqual(["shipped-0", "shipped-1", "shipped-2", "order-1"]);
    const beside = { anchorId: "shipped-0", placement: "after" };
    expect(await send("PUT", "/orders/order-1/board-move?today=2026-02-01", beside)).toMatchObject({
      status: 200,
    });
    const dropped = ["shipped-0", "order-1", "shipped-1", "shipped-2"];
    expect(await shippedCards()).toEqual(dropped);

    expect(await undo(await remove("/orders", { orderIds: ["order-1"] }))).toEqual(allBack(1));

    expect(await shippedCards()).toEqual(dropped);
  });

  test("an item that goes back into another Order than it left is on top there", async () => {
    const deleted = await remove("/orders/items", { collectionIds: ["c-ordered", "c-owned"] });
    await send("POST", "/orders/merge", { orderIds: ["order-1", "order-2"], newOrder });
    const [merged = ""] = await orders();
    await place(`/orders/${merged}/items/order`, ["c-2"], null, "before");

    expect(await undo(deleted)).toEqual(allBack(2));

    const rows = await db
      .select({ id: collection.id, rank: collection.orderRank })
      .from(collection);
    const ranks = new Map(rows.map(({ id, rank }) => [id, rank]));
    expect([ranks.get("c-ordered"), ranks.get("c-owned")]).toEqual([null, null]);
    const items = await itemsOf(merged);
    expect(items.slice(0, 2).toSorted()).toEqual(["c-ordered", "c-owned"]);
  });

  test("an item that left another Order since has its place in the Order it goes back into", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await move("order-2", "c-owned");
    await place("/orders/order-2/items/order", ["c-owned"], null, "after");
    await remove("/orders/order-2/items/c-owned");

    expect(await undo(deleted)).toEqual(allBack(1));

    expect(await itemsOf("order-1")).toEqual(["c-owned", "c-ordered", "c-shipped"]);
  });

  test("a place taken since is shared in one order on every read, and a move there works", async () => {
    const deleted = await remove("/orders", { orderIds: ["order-1"] });
    await db.insert(order).values(
      ["order-3", "order-4"].map((id) => ({
        id,
        userId: ALICE,
        title: id,
        manualRank: 20,
        createdAt: sql`'2026-01-02 03:04:05.123456'::timestamp`,
      })),
    );

    expect(await undo(deleted)).toEqual(allBack(1));

    const shared = ["order-4", "order-3", "order-1", "order-2"];
    for (const id of ["order-1", "order-4", "order-3"]) {
      // An update moves the row to another spot in the table, where a read without a full order finds it.
      await db.update(order).set({ notes: "" }).where(eq(order.id, id));
      expect(await orders()).toEqual(shared);
    }

    expect(await place("/orders/order", ["order-2"], "order-3", "after")).toMatchObject({
      status: 200,
    });
    expect(await orders()).toEqual(["order-4", "order-3", "order-2", "order-1"]);
  });

  test("50 rows go back to 50 places, between the ones that stayed", async () => {
    await db.execute(sql`INSERT INTO "order" (id, user_id, title, manual_rank)
      SELECT 'bulk-' || n, ${ALICE}, 'Bulk ' || n, 100 + n FROM generate_series(1, 120) n`);
    const before = await orders();
    const deleted = await remove("/orders", {
      orderIds: before.filter((_, index) => index % 2 === 0).slice(0, 50),
    });
    await place("/orders/order", ["order-1"], "order-2", "after");

    expect(await undo(deleted)).toEqual(allBack(50));

    expect(await orders()).toEqual([...before.slice(0, 120), "order-2", "order-1"]);
  });
});

describe("an Order Merge takes along what was deleted from its Orders", () => {
  const merge = () => send("POST", "/orders/merge", { orderIds: ["order-1", "order-2"], newOrder });

  test("a deleted item and a removed Owned item go back into the merged Order", async () => {
    const deleted = await remove("/orders/items", { collectionIds: ["c-ordered", "c-owned"] });
    expect(await merge()).toMatchObject({ status: 200 });
    const [merged] = await db.select().from(order);

    expect(await undo(deleted)).toEqual(allBack(2));

    expect(await placeOf("c-ordered")).toEqual({ orderId: merged?.id ?? "", status: "Ordered" });
    expect(await placeOf("c-owned")).toEqual({ orderId: merged?.id ?? "", status: "Owned" });
  });

  test("every item of two emptied Orders goes back into the merged Order", async () => {
    const items = await db.select().from(collection).where(isNotNull(collection.orderId));
    const deleted = await remove("/orders/items", { collectionIds: items.map(({ id }) => id) });
    expect(await merge()).toMatchObject({ status: 200 });
    const [merged] = await db.select().from(order);

    expect(await undo(deleted)).toEqual(allBack(items.length));

    const back = await db.select().from(collection).where(isNotNull(collection.orderId));
    expect(back.map(({ orderId }) => orderId)).toEqual(items.map(() => merged?.id ?? ""));
  });

  test("joining another Order advances its Order Release Date as a move does", async () => {
    const deleted = await remove("/orders/order-1/items/c-ordered");
    await merge();

    await undo(deleted);

    const [merged] = await db.select().from(order);
    expect(merged).toMatchObject({ releaseDate: "2026-05-01", releaseDatePrecision: "month" });
  });

  test("an item that joined another Order since leaves that Order's Release Date alone", async () => {
    await db.insert(order).values({ id: "order-3", userId: ALICE, title: "Mandarake" });
    await db
      .update(collection)
      .set({ itemId: "item-1", releaseId: RELEASE })
      .where(eq(collection.id, "c-owned"));
    const removed = await remove("/orders/order-1/items/c-owned");
    await merge();
    await move("order-3", "c-owned");
    await db.update(order).set({ releaseDate: "2026-04-01" }).where(eq(order.id, "order-3"));

    expect(await undo(removed)).toEqual(without({ itemsInAnotherOrder: 1 }));

    expect(await db.select().from(order).where(eq(order.id, "order-3"))).toMatchObject([
      { releaseDate: "2026-04-01" },
    ]);
  });
});

describe("Trash", () => {
  test("lists what was deleted, newest first, and not what still exists", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-loose"] });
    await remove("/lists/list-1/members", { memberIds: ["m-item"] });
    await remove("/lists", { listIds: ["list-2"] });
    await remove("/orders/order-2/items/c-2");
    await move("order-2", "c-owned");
    await remove("/orders/order-2/items/c-owned");

    const { body } = await send("GET", "/trash?limit=3");

    expect(body).toMatchObject({
      items: [
        { kind: "collectionItem", title: "Saber", itemCount: null },
        { kind: "list", title: "Grails", itemCount: 2 },
        { kind: "collectionItem", title: "Asuka", itemCount: null },
      ],
      totalCount: 4,
    });
    expect(await send("GET", "/trash?limit=3&offset=3")).toMatchObject({
      body: { items: [{ kind: "order", title: "AmiAmi preorder", itemCount: 3 }], totalCount: 4 },
    });
  });

  test("counts in no total", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/collection", { ids: ["c-loose"] });
    await remove("/lists", { listIds: ["list-1"] });

    expect(await send("GET", "/orders/ids")).toMatchObject({
      body: { totalCount: 1, totalSpent: 0, unpaidCosts: 0, activeOrders: 1 },
    });
    expect(await send("GET", "/collection/ids")).toMatchObject({
      body: { totalCount: 1, totalValue: 0 },
    });
    expect(await send("GET", "/lists")).toMatchObject({ body: { totalCount: 1 } });
  });

  test("2,000 Orders and 2,000 Collection Items come back at their places in the lists, with the totals", async () => {
    await db.execute(sql`INSERT INTO "order" (id, user_id, title, shipping_fee, created_at)
      SELECT 'bulk-' || n, ${ALICE}, 'Bulk ' || n, n, now() - make_interval(mins => n)
      FROM generate_series(1, 1998) n`);
    await db.execute(sql`INSERT INTO collection (id, user_id, item_id, status, tags, price, created_at)
      SELECT 'bulk-' || n, ${ALICE}, 'item-1', 'Owned', '{}', n, now() - make_interval(mins => n)
      FROM generate_series(1, 1998) n`);
    for (const [path, idsOf] of [
      ["/orders", (orderIds: string[]) => ({ orderIds })],
      ["/collection", (ids: string[]) => ({ ids })],
    ] as const) {
      const before = await send("GET", `${path}/ids`);
      const { ids } = z.object({ ids: z.array(z.string()) }).parse(before.body);
      expect(ids).toHaveLength(2000);

      const deleted = await remove(path, idsOf(ids));
      expect(deleted.count).toBe(2000);
      expect(await send("GET", `${path}/ids`)).toMatchObject({ body: { ids: [], totalCount: 0 } });

      expect(await undo(deleted)).toEqual(allBack(2000));
      expect(await send("GET", `${path}/ids`)).toEqual(before);
    }
  });

  test("a loose Collection Item is not an Order Item, so removing it as one answers 404", async () => {
    const before = await stored();
    expect(
      await send("DELETE", "/orders/items", { collectionIds: ["c-owned", "c-loose"] }),
    ).toEqual({ status: 404, body: "One or more order items not found" });
    expect(await stored()).toEqual(before);
    expect(await trashCount()).toBe(0);
  });

  test("a row past 30 days is gone, and the next delete sweeps it", async () => {
    const old = await remove("/orders", { orderIds: ["order-1"] });
    const id = await inTrash("AmiAmi preorder");
    await db.update(trash).set({ deletedAt: sql`now() - interval '30 days'` });

    expect(await send("GET", "/trash")).toMatchObject({ body: { items: [], totalCount: 0 } });
    expect(await undo(old)).toEqual(NOT_IN_TRASH);
    expect(await send("DELETE", "/trash", { ids: [id] })).toEqual(NOT_IN_TRASH);
    expect(await trashCount()).toBe(1);

    const recent = await remove("/collection", { ids: ["c-loose"] });
    expect(await trashCount()).toBe(1);
    expect(await undo(recent)).toEqual(allBack(1));
  });

  test("a delete sweeps no other user's rows", async () => {
    await remove("/orders", { orderIds: ["order-1"] });
    await db
      .update(trash)
      .set({ userId: BOB, deletedAt: sql`now() - interval '60 days'` })
      .where(eq(trash.userId, ALICE));

    await remove("/collection", { ids: ["c-loose"] });

    expect(await trashCount()).toBe(2);
  });

  test("a row nothing can read stays in Trash", async () => {
    const deleted = await remove("/collection", { ids: ["c-loose"] });
    await db.update(trash).set({ snapshot: sql`'{"item": 1}'::jsonb` });

    expect(await undo(deleted)).toEqual({ status: 409, body: "This can't be restored." });
    expect(await trashCount()).toBe(1);
  });

  test("a row a later version wrote stays in Trash", async () => {
    const deleted = await remove("/collection", { ids: ["c-loose"] });
    await db.update(trash).set({ version: 2 });

    expect(await undo(deleted)).toEqual({ status: 409, body: "This can't be restored." });
  });

  test("deleting forever removes the rows named and keeps the rest", async () => {
    const order1 = await remove("/orders", { orderIds: ["order-1"] });
    const loose = await remove("/collection", { ids: ["c-loose"] });
    const id = await inTrash("AmiAmi preorder");

    expect(await send("DELETE", "/trash", { ids: [id] })).toEqual({
      status: 200,
      body: { count: 1 },
    });
    expect(await undo(order1)).toEqual(NOT_IN_TRASH);
    expect(await send("DELETE", "/trash", { ids: [id] })).toEqual(NOT_IN_TRASH);
    expect(await undo(loose)).toEqual(allBack(1));
  });

  test("Empty Trash counts no row past 30 days", async () => {
    await remove("/orders", { orderIds: ["order-1", "order-2"] });
    await db
      .update(trash)
      .set({ deletedAt: sql`now() - interval '31 days'` })
      .where(eq(trash.title, "AmiAmi preorder"));

    expect(await send("DELETE", "/trash", { all: true })).toEqual({
      status: 200,
      body: { count: 1 },
    });
  });

  test("Empty Trash deletes all it shows and keeps the Undo of a removal", async () => {
    const order2 = await remove("/orders", { orderIds: ["order-2"] });
    const removal = await remove("/lists/list-1/members", { memberIds: ["m-item"] });

    expect(await send("DELETE", "/trash", { all: true })).toEqual({
      status: 200,
      body: { count: 1 },
    });
    expect(await undo(order2)).toEqual(NOT_IN_TRASH);
    expect(await undo(removal)).toEqual(allBack(1));
    expect(await send("DELETE", "/trash", { all: true })).toEqual({
      status: 200,
      body: { count: 0 },
    });
  });

  test.each([
    ["both a batch and rows", { batchId: RELEASE, ids: [RELEASE] }],
    ["no rows", { ids: [] }],
    ["a user", { batchId: RELEASE, userId: ALICE }],
  ])("a restore that names %s answers 422", async (_, body) => {
    expect(await send("POST", "/trash/restore", body)).toMatchObject({ status: 422 });
  });
});

describe("removals the Trash page does not show", () => {
  const LOOSE = { ids: ["c-loose"] };

  async function removedOwnedItems(count: number, daysAgo: number, userId = ALICE) {
    const batchId = crypto.randomUUID();
    await db.execute(sql`
      INSERT INTO trash (user_id, batch_id, kind, title, order_id, version, snapshot, deleted_at)
      SELECT ${userId}, ${batchId}::uuid, 'detachedItem', 'Held', 'order-1', 1,
        jsonb_build_object('id', 'held-' || n, 'orderId', 'order-1', 'orderRank', NULL),
        now() - make_interval(days => ${daysAgo}::int)
      FROM generate_series(1, ${count}::int) n`);
    return () => db.$count(trash, eq(trash.batchId, batchId));
  }

  test("a delete past 50,000 of them drops the oldest removals, each whole, and no newer one", async () => {
    const oldest = await removedOwnedItems(3, 9);
    const newer = await removedOwnedItems(49_997, 8);

    const removal = await remove("/orders/order-1/items/c-owned");
    expect(await Promise.all([oldest(), newer()])).toEqual([3, 49_997]);

    await remove("/collection", LOOSE);
    expect(await Promise.all([oldest(), newer()])).toEqual([0, 49_997]);
    expect(await undo(removal)).toEqual(allBack(1));
  });

  test("each List Member of a removal counts", async () => {
    const oldest = await removedOwnedItems(1, 9);
    await removedListMembers(50_000);

    await remove("/collection", LOOSE);

    expect(await oldest()).toBe(0);
  });

  test("a dropped removal that also deleted items is no longer undone in part, and Trash still restores those items", async () => {
    const order2 = await remove("/orders", { orderIds: ["order-2"] });
    const removal = await remove("/orders/items", { collectionIds: ["c-owned", "c-ordered"] });
    await removedListMembers(50_000);

    await remove("/collection", LOOSE);

    expect(await undo(removal)).toEqual(NOT_IN_TRASH);
    expect(await placeOf("c-ordered")).toBeUndefined();
    expect(await placeOf("c-owned")).toMatchObject({ orderId: null });
    expect(await restoreFromPage("Miku")).toEqual(allBack(1));
    expect(await undo(order2)).toEqual(allBack(1));
  });

  test("another account's removals stay", async () => {
    const theirs = await removedOwnedItems(50_001, 9, BOB);

    await remove("/collection", LOOSE);

    expect(await theirs()).toBe(50_001);
  });

  describe("while Postgres's row counts for Trash are out of date", () => {
    beforeAll(async () => {
      await db.execute(sql`ALTER TABLE trash SET (autovacuum_enabled = false)`);
    });
    afterAll(async () => {
      await db.execute(sql`ALTER TABLE trash RESET (autovacuum_enabled)`);
    });

    async function removals(count: number, daysAgo: number, members = 0) {
      await db.execute(sql`
        INSERT INTO trash (user_id, batch_id, kind, title, version, snapshot, deleted_at)
        SELECT ${ALICE}, gen_random_uuid(), ${members ? "listMembers" : "detachedItem"}, 'Held', 1,
          jsonb_build_object('members', to_jsonb(array_fill(0, ARRAY[${members}::int]))),
          now() - make_interval(days => ${daysAgo}::int)
        FROM generate_series(1, ${count}::int)`);
    }

    const counted = [
      ["one row", () => removals(1, 9), 1],
      ["only expired rows", () => removals(20_000, 31), 0],
      ["one large removal", () => removedOwnedItems(5000, 9), 5000],
    ] as const;
    const added = [
      ["10,000 removals", () => removals(10_000, 8), (older: number) => older + 10_000],
      ["10,000 removals, half of them past the limit", () => removals(10_000, 8, 10), () => 5000],
      ["10,000 expired removals", () => removals(10_000, 31), (older: number) => older],
      [
        "one removal of 10,000 Order Items",
        () => removedOwnedItems(10_000, 8),
        (older: number) => older + 10_000,
      ],
    ] as const;

    test.each(
      counted.flatMap(([before, count, older]) =>
        added.map(([after, add, left]) => [before, after, count, add, left(older)] as const),
      ),
    )("a delete stays fast when they show %s, then come %s", async (_, __, count, add, left) => {
      await count();
      await db.execute(sql`ANALYZE trash`);
      await add();

      await db.transaction(async (tx) => {
        await tx.execute(sql`SET LOCAL statement_timeout = '4s'`);
        await moveToTrash(tx, ALICE, { records: [], deletes: [] });
      });

      expect(await db.$count(trash)).toBe(left);
    });

    test("a delete stays fast on a connection that deleted while Trash was nearly empty", async () => {
      const deleteNothing = (tx: Parameters<typeof moveToTrash>[0]) =>
        moveToTrash(tx, ALICE, { records: [], deletes: [] });
      await removals(100, 9);
      await db.execute(sql`ANALYZE trash`);

      await db.transaction(async (tx) => {
        for (let run = 0; run < 6; run++) await deleteNothing(tx);
        await removedOwnedItems(40_000, 8);
        await removedListMembers(50_000);
        await tx.execute(sql`SET LOCAL statement_timeout = '2s'`);
        await deleteNothing(tx);
      });

      expect(await db.$count(trash)).toBe(1);
    });
  });
});
// Slow file experiment.
