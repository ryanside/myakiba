import { useCallback, useMemo, useState } from "react";
import type { RowSelectionState } from "@tanstack/react-table";
import type { Saving } from "@/data/client";
import type { useOrdersMutations } from "@/hooks/use-orders";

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

export function useFilteredOutCount(
  selectedIds: ReadonlySet<string>,
  { ids, totalCount }: { readonly ids: readonly string[]; readonly totalCount: number },
  isTakingRowsOff: boolean,
): number {
  const canCountFilteredOut = ids.length === totalCount && !isTakingRowsOff;
  return useMemo(
    () => (canCountFilteredOut ? selectedIds.difference(new Set(ids)).size : 0),
    [canCountFilteredOut, selectedIds, ids],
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

/** The selected Order Items, each with its Order's id. A deleted one leaves the selection. */
export function useOrderItemSelection({
  handleDeleteItem,
  handleDeleteItems,
}: Pick<ReturnType<typeof useOrdersMutations>, "handleDeleteItem" | "handleDeleteItems">) {
  const [selection, setSelection] = useState(new Map<string, string>());
  const deleteItems = useCallback(
    async (collectionIds: ReadonlySet<string>): Saving => {
      const deleted = await handleDeleteItems(collectionIds);
      if (deleted.isOk()) {
        setSelection((current) => withoutOrderItems(current, (id) => collectionIds.has(id)));
      }
      return deleted;
    },
    [handleDeleteItems],
  );
  const deleteItem = useCallback(
    async (orderId: string, itemId: string): Saving => {
      const deleted = await handleDeleteItem(orderId, itemId);
      if (deleted.isOk()) {
        setSelection((current) => withoutOrderItems(current, (id) => id === itemId));
      }
      return deleted;
    },
    [handleDeleteItem],
  );
  const selectedItems = useMemo(
    () => ({ collectionIds: new Set(selection.keys()), orderIds: new Set(selection.values()) }),
    [selection],
  );
  return {
    selectedOrderIdByCollectionId: selection,
    setSelectedOrderIdByCollectionId: setSelection,
    selectedItems,
    deleteItem,
    deleteItems,
  } as const;
}
