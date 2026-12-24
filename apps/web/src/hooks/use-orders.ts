import { useCallback, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useRead, useResourceMutation } from "@/data/client";
import { NO_IDS, useLatestCompleteIds } from "@/data/ordered-list";
import type { Saving } from "@/data/client";
import { useWaitingMoves } from "@/data/manual-order";
import {
  ORDER_MOVES,
  arrangeOrderItemsCommand,
  deleteOrderItemCommand,
  deleteOrderItemsCommand,
  deleteOrdersCommand,
  editOrderCommand,
  setOrderPaidCommand,
  editOrderItemCommand,
  fillOrdersCommand,
  mergeOrdersCommand,
  moveOrderItemsCommand,
  moveOrdersCommand,
  orders as ordersResource,
  ordersListInput,
  splitOrdersCommand,
  ORDER_IDS_KEY,
} from "@/data/resources/orders";
import { fillCollectionItemsCommand } from "@/data/resources/collection";
import type { OrderItemsMove } from "@/data/resources/orders";
import type { OrderChange } from "@/queries/orders";
import { useFilters } from "@/hooks/use-filters";
import { hasActiveFilters, isManual } from "@/lib/filters";
import { useToday } from "@/hooks/use-today";
import {
  holdRowsPending,
  holdRowsPendingThroughFill,
} from "@/hooks/hold-rows-pending-through-fill";
import type { NewOrder, CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { CollectionItemChange } from "@/queries/collection";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { OrderFill } from "@myakiba/contracts/orders/fill";

export function useOrdersFilters() {
  return useFilters("/(app)/orders");
}

export function useOrdersQuery() {
  const { filters } = useOrdersFilters();
  const list = useRead(ordersResource.ids, ordersListInput(filters, useToday()));
  const { data, isPending, isPlaceholderData, isLoadingError, error } = list;
  const everyOrderId = useLatestCompleteIds(ORDER_IDS_KEY, list, hasActiveFilters(filters));

  const ids = data?.ids ?? NO_IDS;
  const arrangedIds = useWaitingMoves(ORDER_MOVES, data);

  return {
    ids: isManual(filters.sort) ? arrangedIds : ids,
    isOfOldFilter: isPlaceholderData,
    everyOrderId,
    totalCount: data?.totalCount ?? 0,
    totalSpent: data?.totalSpent ?? 0,
    activeOrders: data?.activeOrders ?? 0,
    unpaidCosts: data?.unpaidCosts ?? 0,
    isPending,
    isLoadingError,
    error,
  } as const;
}

export function useOrdersMutations(options?: { readonly onOrdersDeleted?: () => Promise<void> }) {
  const [deletingOrderIdList, setDeletingOrderIdList] = useState<readonly string[]>([]);
  const [pendingCollectionItemIdList, setPendingCollectionItemIdList] = useState<readonly string[]>(
    [],
  );
  const [fillingOrderIdList, setFillingOrderIdList] = useState<readonly string[]>([]);
  const deletingOrderIds = useMemo(() => new Set(deletingOrderIdList), [deletingOrderIdList]);
  const fillingOrderIds = useMemo(() => new Set(fillingOrderIdList), [fillingOrderIdList]);
  const pendingCollectionItemIds = useMemo(
    () => new Set(pendingCollectionItemIdList),
    [pendingCollectionItemIdList],
  );

  const editOrderMutation = useResourceMutation(editOrderCommand);
  const setOrderPaidMutation = useResourceMutation(setOrderPaidCommand);
  const deleteOrdersMutation = useResourceMutation(deleteOrdersCommand, {
    ...(options?.onOrdersDeleted && { onSaved: options.onOrdersDeleted }),
  });
  const mergeOrdersMutation = useResourceMutation(mergeOrdersCommand);
  const splitOrdersMutation = useResourceMutation(splitOrdersCommand);
  const editItemMutation = useResourceMutation(editOrderItemCommand);
  const deleteItemMutation = useResourceMutation(deleteOrderItemCommand);
  const deleteItemsMutation = useResourceMutation(deleteOrderItemsCommand);
  const moveItemMutation = useResourceMutation(moveOrderItemsCommand);
  const moveOrdersMutation = useResourceMutation(moveOrdersCommand);
  const arrangeItemsMutation = useResourceMutation(arrangeOrderItemsCommand);
  const fillOrdersMutation = useResourceMutation(fillOrdersCommand);
  const fillItemsMutation = useResourceMutation(fillCollectionItemsCommand);
  const editOrderMutationRef = useRef(editOrderMutation);
  const setOrderPaidMutationRef = useRef(setOrderPaidMutation);
  const deleteOrdersMutationRef = useRef(deleteOrdersMutation);
  const editItemMutationRef = useRef(editItemMutation);
  const deleteItemMutationRef = useRef(deleteItemMutation);
  const moveOrdersMutationRef = useRef(moveOrdersMutation);
  const arrangeItemsMutationRef = useRef(arrangeItemsMutation);
  const fillOrdersMutationRef = useRef(fillOrdersMutation);
  const fillItemsMutationRef = useRef(fillItemsMutation);

  useLayoutEffect(() => {
    editOrderMutationRef.current = editOrderMutation;
    setOrderPaidMutationRef.current = setOrderPaidMutation;
    deleteOrdersMutationRef.current = deleteOrdersMutation;
    editItemMutationRef.current = editItemMutation;
    deleteItemMutationRef.current = deleteItemMutation;
    moveOrdersMutationRef.current = moveOrdersMutation;
    arrangeItemsMutationRef.current = arrangeItemsMutation;
    fillOrdersMutationRef.current = fillOrdersMutation;
    fillItemsMutationRef.current = fillItemsMutation;
  }, [
    editOrderMutation,
    setOrderPaidMutation,
    deleteOrdersMutation,
    editItemMutation,
    deleteItemMutation,
    moveOrdersMutation,
    arrangeItemsMutation,
    fillOrdersMutation,
    fillItemsMutation,
  ]);

  const isOrderPending = useCallback(
    (orderId: string): boolean => fillingOrderIds.has(orderId) || deletingOrderIds.has(orderId),
    [fillingOrderIds, deletingOrderIds],
  );
  const isCollectionItemPending = useCallback(
    (collectionId: string, orderId: string | null): boolean =>
      pendingCollectionItemIds.has(collectionId) ||
      (orderId !== null && fillingOrderIds.has(orderId)),
    [pendingCollectionItemIds, fillingOrderIds],
  );

  const handleMerge = useCallback(
    (values: NewOrder, orderIds: ReadonlySet<string>): Saving =>
      mergeOrdersMutation.run({ values, orderIds: new Set(orderIds) }),
    [mergeOrdersMutation],
  );

  const handleSplit = useCallback(
    (values: NewOrder, collectionIds: ReadonlySet<string>): Saving =>
      splitOrdersMutation.run({ values, collectionIds: new Set(collectionIds) }),
    [splitOrdersMutation],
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

  const handleDeleteOrders = useCallback(
    (orderIds: ReadonlySet<string>): Saving =>
      holdRowsPending(orderIds, setDeletingOrderIdList, () =>
        deleteOrdersMutationRef.current.run({ orderIds: new Set(orderIds) }),
      ),
    [],
  );

  const handleEditItem = useCallback(
    (orderId: string, change: CollectionItemChange): Saving =>
      editItemMutationRef.current.run({ orderId, change }),
    [],
  );

  const handleDeleteItem = useCallback(
    (orderId: string, itemId: string): Saving =>
      deleteItemMutationRef.current.run({ orderId, itemId }),
    [],
  );

  const handleDeleteItems = useCallback(
    (collectionIds: ReadonlySet<string>): Saving =>
      holdRowsPending(collectionIds, setPendingCollectionItemIdList, () =>
        deleteItemsMutation.run({ collectionIds: new Set(collectionIds) }),
      ),
    [deleteItemsMutation],
  );

  const handleMoveItem = useCallback(
    (
      targetOrderId: string,
      collectionIds: ReadonlySet<string>,
      orderIds?: ReadonlySet<string>,
    ): Saving =>
      moveItemMutation.run({
        targetOrderId,
        collectionIds: new Set(collectionIds),
        orderIds: orderIds ? new Set(orderIds) : undefined,
      }),
    [moveItemMutation],
  );

  const handleMoveOrders = useCallback(
    (move: PositionOrderInput): Saving => moveOrdersMutationRef.current.run(move),
    [],
  );

  const handleArrangeItems = useCallback(
    (move: OrderItemsMove): Saving => arrangeItemsMutationRef.current.run(move),
    [],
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
    handleMoveOrders,
    handleArrangeItems,
    handleFillOrders,
    handleFillItems,
    isOrderPending,
    isCollectionItemPending,
    isMerging: mergeOrdersMutation.isPending,
    isSplitting: splitOrdersMutation.isPending,
    isDeletingOrders: deletingOrderIds.size > 0,
    isDeletingItems: deleteItemsMutation.isPending,
    isMovingItems: moveItemMutation.isPending,
    isFillingOrders: fillOrdersMutation.isPending,
    isFillingItems: fillItemsMutation.isPending,
  } as const;
}
