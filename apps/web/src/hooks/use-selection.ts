import { useCallback, useMemo, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";

/** The selection with these ids added or removed. The rest stay as they were. */
export function withSelected(
  selection: RowSelectionState,
  ids: readonly string[],
  selected: boolean,
): RowSelectionState {
  if (selected) return { ...selection, ...Object.fromEntries(ids.map((id) => [id, true])) };
  const removed = new Set(ids);
  return Object.fromEntries(Object.entries(selection).filter(([id]) => !removed.has(id)));
}

export function useSelection() {
  const [selection, setSelection] = useState<RowSelectionState>({});

  const selectedIds = useMemo<ReadonlySet<string>>(
    () => new Set(Object.keys(selection).filter((id) => selection[id])),
    [selection],
  );

  const deselect = useCallback((ids: Iterable<string>) => {
    setSelection((current) => withSelected(current, [...ids], false));
  }, []);

  return {
    selection,
    setSelection,
    selectedIds,
    deselect,
  } as const;
}

/** Takes rows deleted elsewhere out of the selection. A write of one would fail for all of them. */
export function useDeselectGone(
  selectedIds: ReadonlySet<string>,
  everyId: readonly string[] | undefined,
  deselect: (ids: Iterable<string>) => void,
): void {
  const gone = useMemo(
    () => (everyId ? selectedIds.difference(new Set(everyId)) : undefined),
    [everyId, selectedIds],
  );
  if (gone?.size) deselect(gone);
}

/**
 * How many selected rows the page's filters leave out of the list. No filter hides a row past the
 * most a list holds, nor one that a write takes off the list before it saves.
 */
export function useFilteredOutCount(
  selectedIds: ReadonlySet<string>,
  { ids, totalCount }: { readonly ids: readonly string[]; readonly totalCount: number },
  isTakingRowsOff: boolean,
): number {
  const showsEveryMatch = ids.length === totalCount && !isTakingRowsOff;
  return useMemo(
    () => (showsEveryMatch ? selectedIds.difference(new Set(ids)).size : 0),
    [showsEveryMatch, selectedIds, ids],
  );
}

export function withoutOrderItems(
  selection: ReadonlyMap<string, string>,
  removed: (collectionId: string, orderId: string) => boolean,
): Map<string, string> {
  return new Map(
    [...selection].filter(([collectionId, orderId]) => !removed(collectionId, orderId)),
  );
}
