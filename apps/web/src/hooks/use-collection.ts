import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { useRead, useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import { useWaitingMoves } from "@/data/manual-order";
import {
  COLLECTION_MOVES,
  assignToNewOrderCommand,
  assignToOrderCommand,
  collection as collectionResource,
  collectionListInput,
  deleteCollectionItemsCommand,
  fillCollectionItemsCommand,
  moveCollectionItemsCommand,
  updateCollectionItemCommand,
  COLLECTION_IDS_KEY,
} from "@/data/resources/collection";
import { useEveryId } from "@/data/ordered-list";
import { useFilters } from "@/hooks/use-filters";
import { hasActiveFilters, isManual } from "@/lib/filters";
import { holdRowsPendingThroughFill } from "@/hooks/hold-rows-pending-through-fill";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";

export function useCollectionFilters() {
  return useFilters("/(app)/collection");
}

const NO_IDS: readonly string[] = [];

/** The id of every Collection Item the filters match, in order, and their summary. */
export function useCollectionQuery() {
  const { filters } = useCollectionFilters();
  const list = useRead(collectionResource.ids, collectionListInput(filters));
  const { data, isPending, isPlaceholderData, isLoadingError, error } = list;
  const everyItemId = useEveryId(COLLECTION_IDS_KEY, list, hasActiveFilters(filters));
  const ids = data?.ids ?? NO_IDS;
  const arrangedIds = useWaitingMoves(COLLECTION_MOVES, ids);
  const totalValue = data?.totalValue ?? 0;
  const paidItemCount = data?.paidItemCount ?? 0;

  return {
    ids: isManual(filters.sort) ? arrangedIds : ids,
    /** While a new filter's ids load, `ids` still holds the old filter's. */
    isOfOldFilter: isPlaceholderData,
    /** The id of every item there is, when the list was just read whole with no filter on. */
    everyItemId,
    totalCount: data?.totalCount ?? 0,
    totalValue,
    averageItemCost: paidItemCount > 0 ? Math.round(totalValue / paidItemCount) : 0,
    totalItemsThisMonth: data?.totalItemsThisMonth ?? 0,
    isPending,
    isLoadingError,
    error,
  } as const;
}

function addPendingIds(previous: readonly string[], ids: readonly string[]): readonly string[] {
  return [...new Set([...previous, ...ids])];
}

function removePendingIds(previous: readonly string[], ids: readonly string[]): readonly string[] {
  if (ids.length === 0) {
    return previous;
  }

  const idsToRemove = new Set(ids);
  return previous.filter((id) => !idsToRemove.has(id));
}

export function useCollectionOrderMutations() {
  const [pendingCollectionIdList, setPendingCollectionIdList] = useState<readonly string[]>([]);
  const pendingCollectionIds = useMemo(
    () => new Set(pendingCollectionIdList),
    [pendingCollectionIdList],
  );

  const moveItemsMutation = useResourceMutation(assignToOrderCommand);
  const splitItemsMutation = useResourceMutation(assignToNewOrderCommand);
  // Keep the latest mutation objects in refs so these action callbacks can stay stable.
  // Recreating them churns CollectionDataGrid columns and causes editable cells to remount.
  const moveItemsMutationRef = useRef(moveItemsMutation);
  const splitItemsMutationRef = useRef(splitItemsMutation);
  useLayoutEffect(() => {
    moveItemsMutationRef.current = moveItemsMutation;
    splitItemsMutationRef.current = splitItemsMutation;
  }, [moveItemsMutation, splitItemsMutation]);

  const handleAddCollectionItemsToOrder = useCallback(
    async (
      targetOrderId: string,
      collectionIds: ReadonlySet<string>,
      orderIds?: ReadonlySet<string>,
    ): Saving => {
      const ids = [...collectionIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Assigning order...",
        timeout: 0,
      });
      setPendingCollectionIdList((previous) => addPendingIds(previous, ids));

      const saved = await moveItemsMutationRef.current.run({
        targetOrderId,
        collectionIds,
        orderIds,
      });
      toast.close(loadingToastId);
      setPendingCollectionIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [],
  );

  const handleAddCollectionItemsToNewOrder = useCallback(
    async (values: NewOrder, collectionIds: ReadonlySet<string>): Saving => {
      const ids = [...collectionIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Creating order...",
        timeout: 0,
      });
      setPendingCollectionIdList((previous) => addPendingIds(previous, ids));

      const saved = await splitItemsMutationRef.current.run({ values, collectionIds });
      toast.close(loadingToastId);
      setPendingCollectionIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [],
  );

  const isCollectionOrderPending = useCallback(
    (collectionId: string): boolean => pendingCollectionIds.has(collectionId),
    [pendingCollectionIds],
  );

  return {
    handleAddCollectionItemsToOrder,
    handleAddCollectionItemsToNewOrder,
    isCollectionOrderPending,
    isMovingCollectionItems: moveItemsMutation.isPending,
    isSplittingCollectionItems: splitItemsMutation.isPending,
  } as const;
}

export function useCollectionMutations() {
  const [pendingCollectionIdList, setPendingCollectionIdList] = useState<readonly string[]>([]);
  const pendingCollectionIds = useMemo(
    () => new Set(pendingCollectionIdList),
    [pendingCollectionIdList],
  );

  const updateMutation = useResourceMutation(updateCollectionItemCommand);
  const deleteMutation = useResourceMutation(deleteCollectionItemsCommand);
  const fillMutation = useResourceMutation(fillCollectionItemsCommand);
  const moveMutation = useResourceMutation(moveCollectionItemsCommand);
  const updateMutationRef = useRef(updateMutation);
  const deleteMutationRef = useRef(deleteMutation);
  const fillMutationRef = useRef(fillMutation);
  const moveMutationRef = useRef(moveMutation);
  useLayoutEffect(() => {
    updateMutationRef.current = updateMutation;
    deleteMutationRef.current = deleteMutation;
    fillMutationRef.current = fillMutation;
    moveMutationRef.current = moveMutation;
  }, [deleteMutation, fillMutation, moveMutation, updateMutation]);

  const isCollectionPending = useCallback(
    (collectionId: string): boolean => pendingCollectionIds.has(collectionId),
    [pendingCollectionIds],
  );

  const handleDeleteCollectionItems = useCallback(
    (collectionIds: ReadonlySet<string>): Saving =>
      deleteMutationRef.current.run({ ids: [...collectionIds] }),
    [],
  );

  const handleEditCollectionItem = useCallback(
    (change: CollectionItemChange): Saving => updateMutationRef.current.run({ change }),
    [],
  );

  const handleMoveCollectionItems = useCallback(
    (move: PositionOrderInput): Saving => moveMutationRef.current.run(move),
    [],
  );

  const handleFillCollectionItems = useCallback(
    (collectionIds: ReadonlySet<string>, fill: ItemFill): Saving =>
      holdRowsPendingThroughFill(
        "Filling collection items...",
        collectionIds,
        setPendingCollectionIdList,
        () => fillMutationRef.current.run({ ids: [...collectionIds], fill }),
      ),
    [],
  );

  return {
    handleEditCollectionItem,
    handleDeleteCollectionItems,
    handleFillCollectionItems,
    handleMoveCollectionItems,
    isCollectionPending,
    isDeletingCollectionItems: deleteMutation.isPending,
    isFillingCollectionItems: fillMutation.isPending,
  } as const;
}
