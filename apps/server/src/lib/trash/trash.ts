import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";
import { SHOWN_TRASH_KINDS, TRASH_DAYS } from "@myakiba/contracts/trash/schema";
import type { Deleted } from "@myakiba/contracts/trash/schema";
import { collection, item, trash } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import { TRASH_VERSION, collectionColumns } from "./snapshot";
import type { ListMemberRow, TrashRecord } from "./snapshot";

const oldest = sql`now() - make_interval(days => ${TRASH_DAYS})`;
const SHOWN_KINDS: ReadonlySet<TrashRecord["kind"]> = new Set(SHOWN_TRASH_KINDS);
export const stillInTrash = gt(trash.deletedAt, oldest);

/**
 * Runs `deletes`, writes what they take to Trash and answers the delete, all in one statement. Call
 * it last in the transaction: it also sweeps the user's rows past 30 days, and holds their locks only
 * until the commit. The sweep skips a row another request holds, so it never waits.
 */
export async function moveToTrash(
  tx: Tx,
  userId: string,
  {
    records,
    deletes,
    count = records.length,
  }: {
    readonly records: readonly TrashRecord[];
    readonly deletes: readonly SQLWrapper[];
    readonly count?: number;
  },
): Promise<Deleted> {
  const batchId = crypto.randomUUID();
  const expired = tx
    .select({ id: trash.id })
    .from(trash)
    .where(and(eq(trash.userId, userId), lte(trash.deletedAt, oldest)))
    .for("update", { skipLocked: true });
  const steps = [tx.delete(trash).where(inArray(trash.id, expired)), ...deletes].map(
    (statement, index) => sql`${sql.identifier(`step_${index}`)} AS ${statement}`,
  );
  // One JSON parameter, since binding every column of every row slows a bulk delete.
  await tx.execute(sql`WITH ${sql.join(steps, sql`, `)}
    INSERT INTO ${trash} (user_id, batch_id, kind, title, order_id, version, snapshot)
    SELECT ${userId}, ${batchId}::uuid, kind, title, "orderId", ${TRASH_VERSION}::int, snapshot
    FROM jsonb_to_recordset(${JSON.stringify(records)}::text::jsonb)
      AS record(kind text, title text, "orderId" text, snapshot jsonb)`);
  const [only, ...others] = records;
  return {
    batchId,
    count,
    trashed: records.filter(({ kind }) => SHOWN_KINDS.has(kind)).length,
    title: only && others.length === 0 ? only.title : null,
  };
}

/** Locks Collection Items about to be deleted or detached, in id order, with all Trash keeps of them. */
export function lockItemsForTrash(tx: Tx, selected: SQL | undefined) {
  return tx
    .select({ row: collectionColumns, title: item.title })
    .from(collection)
    .innerJoin(item, eq(item.id, collection.itemId))
    .where(selected)
    .orderBy(asc(collection.id))
    .for("update", { of: collection });
}

type LockedItem = Awaited<ReturnType<typeof lockItemsForTrash>>[number];

export function deletedItems(
  items: readonly LockedItem[],
  members: readonly ListMemberRow[],
): TrashRecord[] {
  const places = Map.groupBy(members, (member) => member.collectionId);
  return items.map(({ row, title }) => ({
    kind: "collectionItem",
    title,
    orderId: row.orderId,
    snapshot: { item: row, members: places.get(row.id) ?? [] },
  }));
}

const goingInto = (userId: string, orderIds: readonly string[]) =>
  and(eq(trash.userId, userId), inArray(trash.orderId, orderIds));

/**
 * Locks the Trash rows that go back into these Orders, then runs `lock`, which takes the Orders and
 * their items. A removal that commits in between adds a row this has not locked, so then it gives
 * back every lock and starts over. Once `lock` holds the items, no more can appear. It answers
 * false as soon as `lock` does, which means an Order is missing.
 */
export async function lockTrashOfOrders(
  tx: Tx,
  userId: string,
  orderIds: readonly string[],
  lock: () => Promise<boolean>,
): Promise<boolean> {
  const rows = goingInto(userId, orderIds);
  for (;;) {
    await tx.execute(sql`SAVEPOINT lock_trash_of_orders`);
    const locked = await tx
      .select({ id: trash.id })
      .from(trash)
      .where(rows)
      .orderBy(asc(trash.id))
      .for("update");
    if (!(await lock())) return false;
    if ((await tx.$count(trash, rows)) === locked.length) {
      await tx.execute(sql`RELEASE SAVEPOINT lock_trash_of_orders`);
      return true;
    }
    await tx.execute(sql`ROLLBACK TO SAVEPOINT lock_trash_of_orders`);
  }
}

/** Points the rows that would go back into merged Orders at the Order they became. */
export async function repointTrash(
  tx: Tx,
  userId: string,
  orderIds: readonly string[],
  mergedOrderId: string,
): Promise<void> {
  await tx.update(trash).set({ orderId: mergedOrderId }).where(goingInto(userId, orderIds));
}
