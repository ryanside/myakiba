import type { PositionOrderInput } from "./position-order";

/**
 * The rows with the moved ones next to the anchor, or at an end when there is none. The moved rows
 * keep the order they had among themselves. Undefined when no row that stays is the anchor.
 */
export function movedBeside<Row>(
  rows: readonly Row[],
  idOf: (row: Row) => string,
  {
    movedIds,
    anchorId,
    placement,
  }: Readonly<Omit<PositionOrderInput, "movedIds">> & {
    readonly movedIds: readonly string[];
  },
): Row[] | undefined {
  const moving = new Set(movedIds);
  const moved = rows.filter((row) => moving.has(idOf(row)));
  const rest = rows.filter((row) => !moving.has(idOf(row)));
  let place = placement === "before" ? 0 : rest.length;
  if (anchorId !== null) {
    const anchor = rest.findIndex((row) => idOf(row) === anchorId);
    if (anchor === -1) return undefined;
    place = placement === "before" ? anchor : anchor + 1;
  }
  return [...rest.slice(0, place), ...moved, ...rest.slice(place)];
}
