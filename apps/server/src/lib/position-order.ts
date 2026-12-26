import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";

import { movedBeside } from "@myakiba/contracts/shared/moved-beside";

export type PositionedRow = { readonly id: string; readonly position: number };

export const POSITION_UPDATE_CHUNK_SIZE = 2000;

export function planPositionOrderMove(
  currentRows: readonly PositionedRow[],
  movedIds: readonly string[],
  anchorId: string | null,
  placement: PositionOrderInput["placement"],
) {
  const moving = new Set(movedIds);
  if (currentRows.filter((row) => moving.has(row.id)).length !== movedIds.length)
    return { kind: "not_found" } as const;
  if (anchorId !== null && moving.has(anchorId)) return { kind: "moved", updates: [] } as const;

  const reorderedRows = movedBeside(currentRows, (row) => row.id, {
    movedIds,
    anchorId,
    placement,
  });
  if (!reorderedRows) return { kind: "not_found" } as const;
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
