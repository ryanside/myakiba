import { asc, desc, sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { PageRequest } from "@myakiba/contracts/shared/pagination";
import type { Tx } from "@myakiba/db/tx";
import { planPositionOrderMove } from "@/lib/position-order";

export type RankedRow = { readonly id: string; readonly rank: number | null };

type Request = Pick<PageRequest<string>, "sort" | "order">;

/** Manual Order has one direction, whatever the request says: descending, where Postgres puts nulls first. */
export const directionOf = ({ sort, order }: Request): Request["order"] =>
  sort === "manual" ? "desc" : order;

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

type PositionedRow = { readonly id: string; readonly position: number };

function positionsFromRanks(rows: readonly RankedRow[], unplacedCount: number): PositionedRow[] {
  const highestRank = rows[unplacedCount]?.rank ?? 0;
  return rows.map(({ id, rank }, index) => ({
    id,
    position: -(rank ?? highestRank + unplacedCount - index),
  }));
}

function rowsBelowHighestChange(
  rows: readonly PositionedRow[],
  changes: readonly PositionedRow[],
): PositionedRow[] {
  const highestChange = Math.min(...changes.map(({ position }) => position));
  const changedIds = new Set(changes.map(({ id }) => id));
  return rows.filter(({ id, position }) => position > highestChange && !changedIds.has(id));
}

export function planRankMove(
  rows: readonly RankedRow[],
  { movedIds, anchorId, placement }: PositionOrderInput,
) {
  const placedAt = rows.findIndex(({ rank }) => rank !== null);
  const unplacedCount = placedAt === -1 ? rows.length : placedAt;
  const positioned = positionsFromRanks(rows, unplacedCount);
  const plan = planPositionOrderMove(positioned, movedIds, anchorId, placement);
  if (plan.kind === "not_found") return plan;

  const nowPlaced = rowsBelowHighestChange(positioned.slice(0, unplacedCount), plan.updates);
  const updates = [...plan.updates, ...nowPlaced].map(({ id, position }) => ({
    id,
    rank: -position,
  }));
  return { kind: "moved", updates } as const;
}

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
