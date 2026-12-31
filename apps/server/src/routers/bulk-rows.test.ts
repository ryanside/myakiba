import { beforeEach, describe, expect, test } from "bun:test";
import { eq, sql } from "drizzle-orm";
import { collection, listMember } from "@myakiba/db/schema/figure";
import { writeUnguarded } from "../../test/database";
import { holdOpen, waitForLockWaits } from "../../test/lock-waits";
import { ALICE, BOB, trashApp } from "../../test/trash";

const { db, send, remove, undo, trashCount, seed } = await trashApp();

beforeEach(async () => {
  await db.execute(sql`DELETE FROM "user"`);
  await seed();
});

const FULL = {
  status: 409,
  body: "That would put more than 50,000 entries in your Lists. Remove some, then try again.",
};
const TOO_MANY_ITEMS = {
  status: 409,
  body: "These orders hold more than 5,000 items. Delete fewer orders at once, or remove some items first.",
};
const TOO_LARGE = {
  status: 409,
  body: "This is too much to restore at once. Restore fewer things at a time.",
};

const held = () => db.$count(listMember, eq(listMember.userId, ALICE));

const holdMembers = (count: number, userId = ALICE) =>
  writeUnguarded(db, async (tx) => {
    await tx.execute(sql`
      INSERT INTO list (id, user_id, title, position)
      SELECT ${userId} || '-held-' || n, ${userId}, 'Held ' || n, n FROM generate_series(1, 50) n`);
    await tx.execute(sql`
      INSERT INTO item (id, owner_id, external_id, title)
      SELECT ${userId} || '-item-' || n, ${userId}, 1000 + n, 'Held ' || n
      FROM generate_series(1, 1000) n`);
    return tx.execute(sql`
      INSERT INTO list_member (id, user_id, list_id, item_id, position)
      SELECT ${userId} || '-member-' || n, ${userId}, ${userId} || '-held-' || (n / 1000 + 1),
        ${userId} || '-item-' || (n % 1000 + 1), n
      FROM generate_series(0, ${count - 1}::int) n`);
  });

async function fillTo5000(orderId: string) {
  const missing = 5000 - (await db.$count(collection, eq(collection.orderId, orderId)));
  await db.execute(sql`
    INSERT INTO collection (id, user_id, item_id, order_id, status, tags)
    SELECT ${orderId} || '-' || n, ${ALICE}, 'item-1', ${orderId}, 'Ordered', '{}'
    FROM generate_series(1, ${missing}::int) n`);
}

const add = (listIds: string[], ...items: string[]) =>
  send("PUT", "/lists/targets", { listIds, targets: items.map((id) => ({ type: "item", id })) });

describe("an account's Lists hold 50,000 List Members", () => {
  test("the 50,000th is added, and an add past it adds nothing", async () => {
    await holdMembers(49_999 - (await held()));

    expect(await add([`${ALICE}-held-50`], "item-1", "item-2")).toEqual(FULL);
    expect(await held()).toBe(49_999);
    expect(await add([`${ALICE}-held-50`], "item-1")).toMatchObject({ status: 200 });
    expect(await held()).toBe(50_000);
  });

  test("adding what a List already holds is no add", async () => {
    await holdMembers(50_000 - (await held()));

    expect(await add([`${ALICE}-held-1`], `${ALICE}-item-1`)).toMatchObject({
      status: 200,
      body: { addedCount: 0 },
    });
  });

  test("two adds to different Lists at once at 49,999 add one", async () => {
    await holdMembers(49_999 - (await held()));

    const answers = await Promise.all([
      add([`${ALICE}-held-49`], "item-1"),
      add([`${ALICE}-held-50`], "item-1"),
    ]);

    expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409]);
    expect(await held()).toBe(50_000);
  });

  test("another account's do not count", async () => {
    await holdMembers(50_000, BOB);

    expect(await add(["list-1"], "item-4")).toMatchObject({ status: 200 });
  });

  test("an Undo right after a delete brings a full account's List back", async () => {
    await holdMembers(50_000 - (await held()));

    const deleted = await remove("/lists", { listIds: [`${ALICE}-held-1`] });

    expect(await undo(deleted)).toMatchObject({ status: 200, body: { restored: 1 } });
    expect(await held()).toBe(50_000);
  });

  test("an Undo that no longer fits is refused and keeps the List in Trash", async () => {
    await holdMembers(50_000 - (await held()));
    const deleted = await remove("/lists", { listIds: [`${ALICE}-held-1`] });
    expect(await add([`${ALICE}-held-50`], "item-1")).toMatchObject({ status: 200 });
    const before = await held();

    expect(await undo(deleted)).toEqual(FULL);
    expect(await held()).toBe(before);
    expect(await trashCount()).toBe(1);
  });
});

describe("one request takes at most 5,000 items out of Orders or Trash", () => {
  const itemCount = () => db.$count(collection, eq(collection.userId, ALICE));

  test("Orders with 5,000 items are deleted and undone, and with one more nothing is deleted", async () => {
    await fillTo5000("order-2");
    const before = await itemCount();

    expect(await send("DELETE", "/orders", { orderIds: ["order-1", "order-2"] })).toEqual(
      TOO_MANY_ITEMS,
    );
    expect(await itemCount()).toBe(before);

    const deleted = await remove("/orders", { orderIds: ["order-2"] });
    expect(await undo(deleted)).toMatchObject({ status: 200, body: { restored: 1 } });
    expect(await itemCount()).toBe(before);
  });

  test("an item that joins a 5,000 item Order while its delete waits is counted", async () => {
    await fillTo5000("order-2");
    const before = await itemCount();
    const commitAdd = await holdOpen(async (tx) => {
      await tx.execute(sql`SELECT id FROM "order" WHERE id = 'order-2' FOR UPDATE`);
      return tx.execute(sql`
        INSERT INTO collection (id, user_id, item_id, order_id, status, tags)
        VALUES ('late', ${ALICE}, 'item-1', 'order-2', 'Ordered', '{}')`);
    });
    const deleted = send("DELETE", "/orders", { orderIds: ["order-2"] });
    await waitForLockWaits(1);
    await commitAdd();

    expect(await deleted).toEqual(TOO_MANY_ITEMS);
    expect(await itemCount()).toBe(before + 1);
  });

  test("Orders deleted apart that hold more than 5,000 items are not restored together", async () => {
    await fillTo5000("order-2");
    await remove("/orders", { orderIds: ["order-1"] });
    await remove("/orders", { orderIds: ["order-2"] });
    const rows = await db.execute<{ id: string }>(sql`SELECT id FROM trash`);

    expect(await send("POST", "/trash/restore", { ids: rows.map(({ id }) => id) })).toEqual(
      TOO_LARGE,
    );
    expect(await trashCount()).toBe(2);
    for (const { id } of rows) {
      expect(await send("POST", "/trash/restore", { ids: [id] })).toMatchObject({ status: 200 });
    }
  });

  test("an Order with more than 5,000 items that was deleted before the limit is restored", async () => {
    await fillTo5000("order-2");
    const before = await itemCount();
    await remove("/orders", { orderIds: ["order-2"] });
    await db.execute(sql`
      UPDATE trash SET snapshot = jsonb_set(snapshot, '{items}', (snapshot->'items') ||
        jsonb_set(snapshot->'items'->0, '{id}', '"one-more"'))`);
    const [row] = await db.execute<{ id: string }>(sql`SELECT id FROM trash`);

    expect(await send("POST", "/trash/restore", { ids: [row?.id] })).toMatchObject({
      status: 200,
      body: { restored: 1 },
    });
    expect(await itemCount()).toBe(before + 1);
  });

  test("Trash rows with more than 50,000 List Members are not restored together", async () => {
    await db.execute(sql`
      INSERT INTO trash (user_id, batch_id, kind, title, version, snapshot)
      SELECT ${ALICE}, 'b0000000-0000-4000-8000-000000000001', 'listMembers', 'Held', 1,
        jsonb_build_object('members', jsonb_agg(jsonb_build_object('id', n)))
      FROM generate_series(1, 50001) n GROUP BY n % 2`);

    expect(await undo({ batchId: "b0000000-0000-4000-8000-000000000001" })).toEqual(TOO_LARGE);
    expect(await trashCount()).toBe(2);
  });
});
// Slow file experiment.
