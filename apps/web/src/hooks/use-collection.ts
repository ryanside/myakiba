import { useCallback, useMemo, useState } from "react";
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
import { NO_IDS, useLatestCompleteIds } from "@/data/ordered-list";
import { useAsRef } from "@/hooks/use-as-ref";
import { useFilters } from "@/hooks/use-filters";
import { hasActiveFilters, isManual } from "@/lib/filters";
import { holdRowsPendingWithToast } from "@/hooks/hold-rows-pending";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";

export function useCollectionFilters() {
  return useFilters("/(app)/collection");
}

export function useCollectionQuery() {
  const { filters } = useCollectionFilters();
  const list = useRead(collectionResource.ids, collectionListInput(filters));
  const { data, isPending, isPlaceholderData, isLoadingError, error } = list;
  const everyItemId = useLatestCompleteIds(COLLECTION_IDS_KEY, list, hasActiveFilters(filters));
  const ids = data?.ids ?? NO_IDS;
  const arrangedIds = useWaitingMoves(COLLECTION_MOVES, data);
  const totalValue = data?.totalValue ?? 0;
  const paidItemCount = data?.paidItemCount ?? 0;

  return {
    ids: isManual(filters.sort) ? arrangedIds : ids,
    isOfOldFilter: isPlaceholderData,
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
  const moveItemsMutationRef = useAsRef(moveItemsMutation);
  const splitItemsMutationRef = useAsRef(splitItemsMutation);

  const handleAddCollectionItemsToOrder = useCallback(
    (
      targetOrderId: string,
      collectionIds: ReadonlySet<string>,
      orderIds?: ReadonlySet<string>,
    ): Saving =>
      holdRowsPendingWithToast(
        "Assigning order...",
        collectionIds,
        setPendingCollectionIdList,
        () => moveItemsMutationRef.current.run({ targetOrderId, collectionIds, orderIds }),
      ),
    [moveItemsMutationRef],
  );

  const handleAddCollectionItemsToNewOrder = useCallback(
    (values: NewOrder, collectionIds: ReadonlySet<string>): Saving =>
      holdRowsPendingWithToast("Creating order...", collectionIds, setPendingCollectionIdList, () =>
        splitItemsMutationRef.current.run({ values, collectionIds }),
      ),
    [splitItemsMutationRef],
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
  const updateMutationRef = useAsRef(updateMutation);
  const deleteMutationRef = useAsRef(deleteMutation);
  const fillMutationRef = useAsRef(fillMutation);
  const moveMutationRef = useAsRef(moveMutation);

  const isCollectionPending = useCallback(
    (collectionId: string): boolean => pendingCollectionIds.has(collectionId),
    [pendingCollectionIds],
  );

  const handleDeleteCollectionItems = useCallback(
    (collectionIds: ReadonlySet<string>): Saving =>
      deleteMutationRef.current.run({ ids: [...collectionIds] }),
    [deleteMutationRef],
  );

  const handleEditCollectionItem = useCallback(
    (change: CollectionItemChange): Saving => updateMutationRef.current.run({ change }),
    [updateMutationRef],
  );

  const handleMoveCollectionItems = useCallback(
    (move: PositionOrderInput): Saving => moveMutationRef.current.run(move),
    [moveMutationRef],
  );

  const handleFillCollectionItems = useCallback(
    (collectionIds: ReadonlySet<string>, fill: ItemFill): Saving =>
      holdRowsPendingWithToast(
        "Filling collection items...",
        collectionIds,
        setPendingCollectionIdList,
        () => fillMutationRef.current.run({ ids: [...collectionIds], fill }),
      ),
    [fillMutationRef],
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
