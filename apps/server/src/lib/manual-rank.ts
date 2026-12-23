import { asc, desc, sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { PageRequest } from "@myakiba/contracts/shared/pagination";
import type { Tx } from "@myakiba/db/tx";
import { planPositionOrderMove } from "@/lib/position-order";

/** A row and its place: the highest rank first, after every null, which was never placed. */
export type RankedRow = { readonly id: string; readonly rank: number | null };

type Request = Pick<PageRequest<string>, "sort" | "order">;

/** Manual Order has one direction, whatever the request says: descending, where Postgres puts nulls first. */
export const directionOf = ({ sort, order }: Request): Request["order"] =>
  sort === "manual" ? "desc" : order;

/** Locks the rows in id order, the order every write of several rows takes, and answers them in Manual Order. */
export function lockInManualOrder(
  tx: Tx,
  {
    id,
    rank,
    createdAt,
    where,
  }: {
    readonly id: AnyPgColumn<{ data: string; notNull: true }>;
    readonly rank: AnyPgColumn<{ data: number }>;
    readonly createdAt: AnyPgColumn;
    readonly where: SQL | undefined;
  },
): Promise<RankedRow[]> {
  const locked = tx
    .select({ id, rank, createdAt })
    .from(id.table)
    .where(where)
    .orderBy(asc(id))
    .for("no key update")
    .as("locked");
  return tx
    .select({ id: locked.id, rank: locked.rank })
    .from(locked)
    .orderBy(desc(locked.rank), desc(locked.createdAt), desc(locked.id));
}

/**
 * The ranks to write so that `rows`, given in Manual Order, take the order the move asks for. A row
 * that was never placed keeps no rank while it is above every row the move changes, so a row added
 * later still lands on top.
 */
export function planRankMove(
  rows: readonly RankedRow[],
  { movedIds, anchorId, placement }: PositionOrderInput,
) {
  const placedAt = rows.findIndex(({ rank }) => rank !== null);
  const unplacedCount = placedAt === -1 ? rows.length : placedAt;
  const highestRank = rows[unplacedCount]?.rank ?? 0;
  // The planner numbers from the top down, so a position is a rank negated.
  const positioned = rows.map(({ id, rank }, index) => ({
    id,
    position: -(rank ?? highestRank + unplacedCount - index),
  }));
  const plan = planPositionOrderMove(positioned, movedIds, anchorId, placement);
  if (plan.kind === "not_found") return plan;

  const topPosition = Math.min(...plan.updates.map(({ position }) => position));
  const movedPast = new Set(plan.updates.map(({ id }) => id));
  const nowPlaced = positioned
    .slice(0, unplacedCount)
    .filter(({ id, position }) => position > topPosition && !movedPast.has(id));
  const updates = [...plan.updates, ...nowPlaced].map(({ id, position }) => ({
    id,
    rank: -position,
  }));
  return { kind: "moved", updates } as const;
}

/** Writes the ranks in one statement. It leaves `updated_at`, since a place is not a detail of the row. */
export async function writeRanks(
  tx: Tx,
  rank: AnyColumn,
  updates: readonly { readonly id: string; readonly rank: number }[],
): Promise<void> {
  if (updates.length === 0) return;
  await tx.execute(sql`
    UPDATE ${rank.table} AS ranked SET ${sql.identifier(rank.name)} = placed.rank
    FROM jsonb_to_recordset(${JSON.stringify(updates)}::text::jsonb) AS placed(id text, rank integer)
    WHERE ranked.id = placed.id
  `);
}
