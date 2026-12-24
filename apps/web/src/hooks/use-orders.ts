import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "@/components/ui/toast";
import { useRead, useResourceMutation } from "@/data/client";
import type { Saving } from "@/data/client";
import {
  deleteOrderItemCommand,
  deleteOrderItemsCommand,
  deleteOrdersCommand,
  editOrderCommand,
  setOrderPaidCommand,
  editOrderItemCommand,
  fillOrdersCommand,
  mergeOrdersCommand,
  moveOrderItemsCommand,
  orders as ordersResource,
  ordersListInput,
  splitOrdersCommand,
  useWaitingEdits,
} from "@/data/resources/orders";
import { fillCollectionItemsCommand } from "@/data/resources/collection";
import type { OrderChange } from "@/queries/orders";
import { useFilters } from "@/hooks/use-filters";
import { useToday } from "@/hooks/use-today";
import { holdRowsPendingThroughFill } from "@/hooks/hold-rows-pending-through-fill";
import { hasActiveFiltersOrSorting } from "@/lib/filters";
import type { NewOrder, CascadeOptions, OrderFilters } from "@myakiba/contracts/orders/schema";
import type { CollectionItemChange } from "@/queries/collection";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { OrderFill } from "@myakiba/contracts/orders/fill";

const NO_FILTERS: OrderFilters = {};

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

export function useOrdersFilters() {
  return useFilters("/(app)/orders", { resetOffsetOnFilterChange: true });
}

export function useOrdersListInput() {
  const { filters } = useOrdersFilters();
  return ordersListInput(filters, useToday());
}

export function useOrdersQuery() {
  const list = useOrdersListInput();
  const filtersActive = hasActiveFiltersOrSorting(list);

  const { data, isPending, isLoadingError, error, status } = useRead(ordersResource.list, list);
  const withWaitingEdits = useWaitingEdits();
  const orders = useMemo(
    () => data?.items.map(withWaitingEdits) ?? [],
    [data?.items, withWaitingEdits],
  );

  return {
    orders,
    totalCount: data?.totalCount ?? 0,
    totalSpent: data?.totalSpent ?? 0,
    activeOrders: data?.activeOrders ?? 0,
    unpaidCosts: data?.unpaidCosts ?? 0,
    isPending,
    isLoadingError,
    error,
    status,
    filtersActive,
  } as const;
}

export function useOrdersMutations(options?: { readonly filters?: OrderFilters }) {
  const list = options?.filters ?? NO_FILTERS;
  const filtersActive = hasActiveFiltersOrSorting(list);

  const [pendingOrderIdList, setPendingOrderIdList] = useState<readonly string[]>([]);
  const [pendingCollectionItemIdList, setPendingCollectionItemIdList] = useState<readonly string[]>(
    [],
  );
  const [fillingOrderIdList, setFillingOrderIdList] = useState<readonly string[]>([]);
  const pendingOrderIds = useMemo(() => new Set(pendingOrderIdList), [pendingOrderIdList]);
  const fillingOrderIds = useMemo(() => new Set(fillingOrderIdList), [fillingOrderIdList]);
  const pendingCollectionItemIds = useMemo(
    () => new Set(pendingCollectionItemIdList),
    [pendingCollectionItemIdList],
  );
  const listRef = useRef(list);

  const editOrderMutation = useResourceMutation(editOrderCommand);
  const setOrderPaidMutation = useResourceMutation(setOrderPaidCommand);
  const deleteOrdersMutation = useResourceMutation(deleteOrdersCommand);
  const mergeOrdersMutation = useResourceMutation(mergeOrdersCommand);
  const splitOrdersMutation = useResourceMutation(splitOrdersCommand);
  const editItemMutation = useResourceMutation(editOrderItemCommand);
  const deleteItemMutation = useResourceMutation(deleteOrderItemCommand);
  const deleteItemsMutation = useResourceMutation(deleteOrderItemsCommand);
  const moveItemMutation = useResourceMutation(moveOrderItemsCommand);
  const fillOrdersMutation = useResourceMutation(fillOrdersCommand);
  const fillItemsMutation = useResourceMutation(fillCollectionItemsCommand);
  const editOrderMutationRef = useRef(editOrderMutation);
  const setOrderPaidMutationRef = useRef(setOrderPaidMutation);
  const deleteOrdersMutationRef = useRef(deleteOrdersMutation);
  const editItemMutationRef = useRef(editItemMutation);
  const deleteItemMutationRef = useRef(deleteItemMutation);
  const fillOrdersMutationRef = useRef(fillOrdersMutation);
  const fillItemsMutationRef = useRef(fillItemsMutation);

  useLayoutEffect(() => {
    listRef.current = list;
    editOrderMutationRef.current = editOrderMutation;
    setOrderPaidMutationRef.current = setOrderPaidMutation;
    deleteOrdersMutationRef.current = deleteOrdersMutation;
    editItemMutationRef.current = editItemMutation;
    deleteItemMutationRef.current = deleteItemMutation;
    fillOrdersMutationRef.current = fillOrdersMutation;
    fillItemsMutationRef.current = fillItemsMutation;
  }, [
    list,
    editOrderMutation,
    setOrderPaidMutation,
    deleteOrdersMutation,
    editItemMutation,
    deleteItemMutation,
    fillOrdersMutation,
    fillItemsMutation,
  ]);

  const isOrderPending = useCallback(
    (orderId: string): boolean => pendingOrderIds.has(orderId) || fillingOrderIds.has(orderId),
    [pendingOrderIds, fillingOrderIds],
  );
  const isCollectionItemPending = useCallback(
    (collectionId: string, orderId: string | null): boolean =>
      pendingCollectionItemIds.has(collectionId) ||
      (orderId !== null && fillingOrderIds.has(orderId)),
    [pendingCollectionItemIds, fillingOrderIds],
  );

  const handleMerge = useCallback(
    async (values: NewOrder, orderIds: ReadonlySet<string>): Saving => {
      const mutableOrderIds = new Set(orderIds);

      if (!filtersActive) {
        return mergeOrdersMutation.run({ values, orderIds: mutableOrderIds, list });
      }

      const ids = [...mutableOrderIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Merging orders...",
        timeout: 0,
      });
      setPendingOrderIdList((previous) => addPendingIds(previous, ids));

      const saved = await mergeOrdersMutation.run({ values, orderIds: mutableOrderIds, list });
      toast.close(loadingToastId);
      setPendingOrderIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [filtersActive, list, mergeOrdersMutation],
  );

  const handleSplit = useCallback(
    async (values: NewOrder, collectionIds: ReadonlySet<string>): Saving => {
      const mutableCollectionIds = new Set(collectionIds);

      if (!filtersActive) {
        return splitOrdersMutation.run({ values, collectionIds: mutableCollectionIds });
      }

      const ids = [...mutableCollectionIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Creating order...",
        timeout: 0,
      });
      setPendingCollectionItemIdList((previous) => addPendingIds(previous, ids));

      const saved = await splitOrdersMutation.run({ values, collectionIds: mutableCollectionIds });
      toast.close(loadingToastId);
      setPendingCollectionItemIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [filtersActive, splitOrdersMutation],
  );

  const handleEditOrder = useCallback(
    (values: OrderChange, cascadeOptions: CascadeOptions): Saving =>
      editOrderMutationRef.current.run({ values, cascadeOptions }),
    [],
  );

  const handleSetOrderPaid = useCallback(
    (orderId: string, paid: boolean): Saving =>
      setOrderPaidMutationRef.current.run({ orderId, paid }),
    [],
  );

  const handleDeleteOrders = useCallback(async (orderIds: ReadonlySet<string>): Saving => {
    const deleteOrdersMutationState = deleteOrdersMutationRef.current;
    const mutableOrderIds = new Set(orderIds);
    const deleteList = listRef.current;
    if (!hasActiveFiltersOrSorting(deleteList)) {
      return deleteOrdersMutationState.run({ orderIds: mutableOrderIds, list: deleteList });
    }

    const ids = [...mutableOrderIds];
    const loadingToastId = toast.add({
      type: "loading",
      title: "Deleting orders...",
      timeout: 0,
    });
    setPendingOrderIdList((previous) => addPendingIds(previous, ids));

    const saved = await deleteOrdersMutationState.run({
      orderIds: mutableOrderIds,
      list: deleteList,
    });
    toast.close(loadingToastId);
    setPendingOrderIdList((previous) => removePendingIds(previous, ids));
    return saved;
  }, []);

  const handleEditItem = useCallback(
    async (orderId: string, change: CollectionItemChange): Saving => {
      const editItemMutationState = editItemMutationRef.current;
      const editList = listRef.current;
      if (!hasActiveFiltersOrSorting(editList)) {
        return editItemMutationState.run({ orderId, change, list: editList });
      }

      setPendingCollectionItemIdList((previous) => addPendingIds(previous, [change.id]));

      const saved = await editItemMutationState.run({ orderId, change, list: editList });
      setPendingCollectionItemIdList((previous) => removePendingIds(previous, [change.id]));
      return saved;
    },
    [],
  );

  const handleDeleteItem = useCallback(async (orderId: string, itemId: string): Saving => {
    const deleteItemMutationState = deleteItemMutationRef.current;
    const deleteList = listRef.current;
    if (!hasActiveFiltersOrSorting(deleteList)) {
      return deleteItemMutationState.run({ orderId, itemId, list: deleteList });
    }

    setPendingCollectionItemIdList((previous) => addPendingIds(previous, [itemId]));

    const saved = await deleteItemMutationState.run({ orderId, itemId, list: deleteList });
    setPendingCollectionItemIdList((previous) => removePendingIds(previous, [itemId]));
    return saved;
  }, []);

  const handleDeleteItems = useCallback(
    async (collectionIds: ReadonlySet<string>): Saving => {
      const mutableCollectionIds = new Set(collectionIds);

      if (!filtersActive) {
        return deleteItemsMutation.run({ collectionIds: mutableCollectionIds });
      }

      const ids = [...mutableCollectionIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Deleting items...",
        timeout: 0,
      });
      setPendingCollectionItemIdList((previous) => addPendingIds(previous, ids));

      const saved = await deleteItemsMutation.run({ collectionIds: mutableCollectionIds });
      toast.close(loadingToastId);
      setPendingCollectionItemIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [filtersActive, deleteItemsMutation],
  );

  const handleMoveItem = useCallback(
    async (
      targetOrderId: string,
      collectionIds: ReadonlySet<string>,
      orderIds?: ReadonlySet<string>,
    ): Saving => {
      const mutableCollectionIds = new Set(collectionIds);
      const mutableOrderIds = orderIds ? new Set(orderIds) : undefined;

      if (!filtersActive) {
        return moveItemMutation.run({
          targetOrderId,
          collectionIds: mutableCollectionIds,
          orderIds: mutableOrderIds,
        });
      }

      const ids = [...mutableCollectionIds];
      const loadingToastId = toast.add({
        type: "loading",
        title: "Moving items...",
        timeout: 0,
      });
      setPendingCollectionItemIdList((previous) => addPendingIds(previous, ids));

      const saved = await moveItemMutation.run({
        targetOrderId,
        collectionIds: mutableCollectionIds,
        orderIds: mutableOrderIds,
      });
      toast.close(loadingToastId);
      setPendingCollectionItemIdList((previous) => removePendingIds(previous, ids));
      return saved;
    },
    [filtersActive, moveItemMutation],
  );

  const handleFillOrders = useCallback(
    (orderIds: ReadonlySet<string>, fill: OrderFill): Saving =>
      holdRowsPendingThroughFill("Filling orders...", orderIds, setFillingOrderIdList, () =>
        fillOrdersMutationRef.current.run({ orderIds: [...orderIds], fill }),
      ),
    [],
  );

  const handleFillItems = useCallback(
    (collectionIds: ReadonlySet<string>, fill: ItemFill): Saving =>
      holdRowsPendingThroughFill(
        "Filling items...",
        collectionIds,
        setPendingCollectionItemIdList,
        () => fillItemsMutationRef.current.run({ ids: [...collectionIds], fill }),
      ),
    [],
  );

  return {
    handleEditOrder,
    handleDeleteOrders,
    handleMerge,
    handleSplit,
    handleSetOrderPaid,
    handleEditItem,
    handleDeleteItem,
    handleDeleteItems,
    handleMoveItem,
    handleFillOrders,
    handleFillItems,
    isOrderPending,
    isCollectionItemPending,
    isMerging: mergeOrdersMutation.isPending,
    isSplitting: splitOrdersMutation.isPending,
    isDeletingOrders: deleteOrdersMutation.isPending,
    isDeletingItems: deleteItemsMutation.isPending,
    isMovingItems: moveItemMutation.isPending,
    isFillingOrders: fillOrdersMutation.isPending,
    isFillingItems: fillItemsMutation.isPending,
  } as const;
}
