import { and, asc, eq, gt, inArray, lte, sql } from "drizzle-orm";
import type { SQL, SQLWrapper } from "drizzle-orm";
import { SHOWN_TRASH_KINDS, TRASH_DAYS } from "@myakiba/contracts/trash/schema";
import type { Deleted } from "@myakiba/contracts/trash/schema";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { collection, item, trash } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import { TRASH_VERSION, collectionColumns } from "./snapshot";
import type { ListMemberRow, TrashRecord } from "./snapshot";

const oldest = sql`now() - make_interval(days => ${TRASH_DAYS})`;
const SHOWN_KINDS: ReadonlySet<TrashRecord["kind"]> = new Set(SHOWN_TRASH_KINDS);
export const stillInTrash = gt(trash.deletedAt, oldest);

const MAX_UNDO_ONLY_ROWS = 10 * WRITE_LIMITS.ids;

const isShown = inArray(trash.kind, SHOWN_TRASH_KINDS);
const undoOnlyRows = sql`CASE ${trash.kind}
  WHEN 'detachedItem' THEN 1
  WHEN 'listMembers' THEN jsonb_array_length(${trash.snapshot}->'members')
  ELSE 0 END`;

/**
 * Finds rows by primary key instead of a join, which can run its other side again for each row of Trash when Postgres's
 * row counts are out of date and then takes minutes at 50,000 rows. The user and the date are not checked again at the
 * lock, so no write may change a row's `user_id` or `deleted_at`, or move it into another removal.
 */
const isOneOf = (ids: SQLWrapper) => sql`${trash.id} = ANY(ARRAY(${ids}))`;

function dropOldestHidden(tx: Tx, userId: string): SQL {
  const droppedAnd = (kind: SQL) => isOneOf(sql`SELECT id FROM dropped WHERE ${kind}`);
  const pastLimit = sql`FROM batch WHERE held > ${MAX_UNDO_ONLY_ROWS}`;
  return sql`batch AS (
      SELECT ${trash.batchId} AS id, array_agg(${trash.id}) AS ids,
        SUM(SUM(${undoOnlyRows})) OVER (ORDER BY MAX(${trash.deletedAt}) DESC, ${trash.batchId}) AS held
      FROM ${trash} WHERE ${and(eq(trash.userId, userId), stillInTrash)}
      GROUP BY ${trash.batchId} HAVING SUM(${undoOnlyRows}) > 0
    ), locked AS (
      SELECT ${trash.id}, ${isShown} AS shown, ${trash.batchId}
      FROM ${trash} WHERE ${isOneOf(sql`SELECT unnest(ids) ${pastLimit}`)}
      FOR UPDATE SKIP LOCKED
    ), dropped AS (
      SELECT id, shown
      FROM (
        SELECT id, shown, COUNT(id) OVER removal = MAX(size) OVER removal AS whole
        FROM (
          SELECT id, shown, batch_id, NULL AS size FROM locked
          UNION ALL SELECT NULL, NULL, id, cardinality(ids) ${pastLimit}
        ) AS counted
        WINDOW removal AS (PARTITION BY batch_id)
      ) AS removed
      WHERE whole AND id IS NOT NULL
    ), hidden AS ${tx.delete(trash).where(droppedAnd(sql`NOT shown`))},
    kept AS ${tx
      .update(trash)
      .set({ batchId: sql`gen_random_uuid()` })
      .where(droppedAnd(sql`shown`))}`;
}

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
  const steps = [tx.delete(trash).where(isOneOf(expired)), ...deletes].map(
    (statement, index) => sql`${sql.identifier(`step_${index}`)} AS ${statement}`,
  );
  // Postgres can keep the plan it made while Trash was nearly empty, which takes seconds once it holds 100,000 rows.
  await tx.execute(sql`SET LOCAL plan_cache_mode = force_custom_plan`);
  await tx.execute(sql`WITH ${dropOldestHidden(tx, userId)}, ${sql.join(steps, sql`, `)}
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

export async function repointTrash(
  tx: Tx,
  userId: string,
  orderIds: readonly string[],
  mergedOrderId: string,
): Promise<void> {
  await tx.update(trash).set({ orderId: mergedOrderId }).where(goingInto(userId, orderIds));
}
