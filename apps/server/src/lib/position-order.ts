import { and, inArray, sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { Tx } from "@myakiba/db/tx";

export type PositionedRow = { readonly id: string; readonly position: number };

const POSITION_UPDATE_CHUNK_SIZE = 2000;

export function planPositionOrderMove(
  currentRows: readonly PositionedRow[],
  movedIds: readonly string[],
  anchorId: string | null,
  placement: PositionOrderInput["placement"],
) {
  const movedIdSet = new Set(movedIds);
  const movedRows = currentRows.filter((row) => movedIdSet.has(row.id));
  if (movedRows.length !== movedIds.length) return { kind: "not_found" } as const;

  if (anchorId !== null && movedIdSet.has(anchorId)) {
    return { kind: "moved", updates: [] } as const;
  }

  const remainingRows = currentRows.filter((row) => !movedIdSet.has(row.id));
  let insertionIndex: number;
  if (anchorId === null) {
    insertionIndex = placement === "before" ? 0 : remainingRows.length;
  } else {
    const anchorIndex = remainingRows.findIndex((row) => row.id === anchorId);
    if (anchorIndex === -1) return { kind: "not_found" } as const;
    insertionIndex = anchorIndex + (placement === "after" ? 1 : 0);
  }

  const reorderedRows = [
    ...remainingRows.slice(0, insertionIndex),
    ...movedRows,
    ...remainingRows.slice(insertionIndex),
  ];
  // Each row takes its slot's position, raised past the row before it, so rows that shared a
  // position read back in the order asked whatever breaks the tie.
  let previousPosition = Number.NEGATIVE_INFINITY;
  const updates = reorderedRows.flatMap((row, index) => {
    const slot = currentRows[index];
    if (!slot) return [];
    const position = Math.max(slot.position, previousPosition + 1);
    previousPosition = position;
    return position === row.position ? [] : [{ id: row.id, position }];
  });

  return { kind: "moved", updates } as const;
}

/** Saves each row's new position. `owned` names the rows of the order, so Postgres finds them by its index. */
export async function writePositions(
  tx: Tx,
  { id, position }: { readonly id: AnyColumn; readonly position: AnyColumn },
  owned: SQL,
  updates: readonly PositionedRow[],
): Promise<void> {
  for (let index = 0; index < updates.length; index += POSITION_UPDATE_CHUNK_SIZE) {
    const chunk = updates.slice(index, index + POSITION_UPDATE_CHUNK_SIZE);
    const cases = chunk.map((row) => sql`WHEN ${row.id} THEN ${row.position}`);
    const ids = chunk.map((row) => row.id);
    await tx.execute(sql`
      UPDATE ${id.table}
      SET ${sql.identifier(position.name)} = CASE ${id} ${sql.join(cases, sql` `)} ELSE ${position} END
      WHERE ${and(owned, inArray(id, ids))}
    `);
  }
}
