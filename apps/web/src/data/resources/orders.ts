import { keepPreviousData, useIsMutating, useMutationState } from "@tanstack/react-query";
import type { Mutation, QueryClient } from "@tanstack/react-query";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type {
  CascadeOptions,
  NewOrder,
  OrderFilters,
  OrderItemsQuery,
  OrdersPageSearch,
} from "@myakiba/contracts/orders/schema";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { Order, OrderItem, OrdersPage } from "@myakiba/contracts/orders/types";
import type { Page } from "@myakiba/contracts/shared/pagination";
import { shownMessageOf } from "../api";
import { hasActiveFiltersOrSorting } from "@/lib/filters";
import { releaseMonthRange } from "@/lib/release-month";
import { updateCollectionItem } from "@/queries/collection";
import {
  deleteOrderItem,
  deleteOrderItems,
  deleteOrders,
  editOrder,
  fillOrders,
  getOrder,
  getOrderItemReleases,
  getOrderItems,
  getMergeDraft,
  getNewOrderDraft,
  getOrders,
  mergeOrders,
  moveItem,
  splitOrders,
  fillOrderPaid,
} from "@/queries/orders";
import type { OrderChange, OrdersListInput } from "@/queries/orders";
import { Result } from "better-result";
import { useCallback } from "react";
import { MoveTargetGone } from "@/lib/errors/move-target-gone";
import { FILL_FIELD } from "@/lib/fill-fields";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, messageAs, rootedRead } from "../client";

const orderItemsOf = (orderId: string) => ["orderItems", orderId] as const;

export const ORDER_ITEM_PAGE_SIZE = 12;
const FIRST_ORDER_ITEMS_PAGE = { pageIndex: 0, pageSize: ORDER_ITEM_PAGE_SIZE } as const;

export function ordersListInput(
  { releaseMonth, ...search }: OrdersPageSearch,
  today: string,
): OrdersListInput {
  const filters = search.overdue === true ? { ...search, today } : search;
  if (releaseMonth === undefined) return filters;
  const { start, end } = releaseMonthRange(releaseMonth, today);
  return { ...filters, releaseDateStart: start, releaseDateEnd: end };
}

export function orderItemsInput(
  orderId: string,
  {
    pageIndex,
    pageSize,
  }: { readonly pageIndex: number; readonly pageSize: number } = FIRST_ORDER_ITEMS_PAGE,
  sort?: { readonly id: string; readonly desc: boolean },
) {
  return {
    orderId,
    query: {
      limit: pageSize,
      offset: pageIndex * pageSize,
      sort: (sort?.id as OrderItemsQuery["sort"] | undefined) ?? "createdAt",
      order: sort?.desc === false ? "asc" : "desc",
    } satisfies OrderItemsQuery,
  };
}

export const orders = {
  list: rootedRead("orders", {
    key: (filters: OrdersListInput) => ["orders", filters] as const,
    load: getOrders,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  }),
  detail: rootedRead("orders", {
    key: (orderId: string) => ["order", orderId] as const,
    load: getOrder,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  items: rootedRead("orders", {
    key: ({ orderId, query }: { readonly orderId: string; readonly query: OrderItemsQuery }) =>
      [...orderItemsOf(orderId), query] as const,
    load: ({ orderId, query }) => getOrderItems(orderId, query),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  }),
  itemReleases: rootedRead("orders", {
    key: (orderId: string) => ["orderItemReleases", orderId] as const,
    load: getOrderItemReleases,
    staleTime: 30_000,
  }),
  mergeDraft: rootedRead("orderMergeDraft", {
    key: ({ dialogOpening, orderIds }: MergeDraftRead) =>
      ["orderMergeDraft", dialogOpening, orderIds] as const,
    load: ({ orderIds }) => getMergeDraft(orderIds),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  }),
  newOrderDraft: rootedRead("orderNewDraft", {
    key: ({ dialogOpening, collectionIds }: NewOrderDraftRead) =>
      ["orderNewDraft", dialogOpening, collectionIds] as const,
    load: ({ collectionIds }) => getNewOrderDraft(collectionIds),
    retry: false,
    staleTime: Infinity,
    gcTime: 0,
  }),
};

type MergeDraftRead = { readonly dialogOpening: string; readonly orderIds: readonly string[] };
type NewOrderDraftRead = {
  readonly dialogOpening: string;
  readonly collectionIds: readonly string[];
};

/** The orders list the page shows. Optimistic patches touch it only when no filter or sort is on. */
type OnList = { readonly list: OrderFilters };

const feesOf = ({ shippingFee, taxes, duties, tariffs, miscFees }: Order): number =>
  shippingFee + taxes + duties + tariffs + miscFees;

function withChange(order: Order, change: OrderChange): Order {
  const changed = { ...order, ...change };
  return { ...changed, total: order.total + feesOf(changed) - feesOf(order) };
}

/** Shows a change on the Order's page, and on the orders list when no filter or sort is on. */
async function patchOrder(
  queryClient: QueryClient,
  change: OrderChange,
  list: OrderFilters,
): Promise<() => void> {
  const detailKey = orders.detail.key(change.orderId);
  await queryClient.cancelQueries({ queryKey: detailKey });
  const previousDetail = queryClient.getQueryData<Order>(detailKey);
  queryClient.setQueryData<Order>(detailKey, (old) => (old ? withChange(old, change) : old));

  const listKey = orders.list.key(list);
  let previousList: OrdersPage | undefined;
  if (!hasActiveFiltersOrSorting(list)) {
    await queryClient.cancelQueries({ queryKey: listKey });
    previousList = queryClient.getQueryData<OrdersPage>(listKey);
    queryClient.setQueryData<OrdersPage>(listKey, (old) =>
      old
        ? {
            ...old,
            items: old.items.map((order) =>
              order.orderId === change.orderId ? withChange(order, change) : order,
            ),
          }
        : old,
    );
  }

  return () => {
    if (previousList) queryClient.setQueryData<OrdersPage>(listKey, previousList);
    if (previousDetail) queryClient.setQueryData<Order>(detailKey, previousDetail);
  };
}

/**
 * Every Order edit, Paid change and Order Fill in the tab, so the last one made is the last one
 * saved, and a failed one's rollback never puts an older Order back over a newer edit.
 */
export const ORDER_EDITS = "order-edits";

const isOrderEdit = ({ options }: Mutation) => options.scope?.id === ORDER_EDITS;

/** Whether an Order edit is saving or waits its turn, so a draft read from the server must wait too. */
export const useOrderEditsUnsaved = () => useIsMutating({ predicate: isOrderEdit }) > 0;

/** Matches an Order edit that waits its turn. The one being saved is already in the cache. */
const waitsItsTurn = (mutation: Mutation) =>
  mutation.state.status === "pending" && mutation.state.isPaused && isOrderEdit(mutation);

/** The input of an Order edit or of a Paid change. The queue's other writes have neither shape. */
type WaitingInput = {
  readonly values?: OrderChange;
  readonly orderId?: string;
  readonly paid?: boolean;
};

/**
 * Puts an Order's waiting edits on the cached Order, oldest first, so a page shows, and an editor
 * opens on, what the collector last chose.
 */
export function useWaitingEdits(): (cached: Order) => Order {
  const inputs = useMutationState({
    filters: { predicate: waitsItsTurn },
    select: ({ state }) => state.variables as WaitingInput,
  });
  return useCallback(
    (cached) =>
      inputs.reduce((order, { values, orderId = "", paid }) => {
        const change = paid === undefined ? values : { orderId, paid };
        return change?.orderId === order.orderId ? withChange(order, change) : order;
      }, cached),
    [inputs],
  );
}

export const editOrderCommand = defineCommand({
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    values,
    cascadeOptions,
  }: { readonly values: OrderChange; readonly cascadeOptions: CascadeOptions } & OnList) =>
    editOrder(values, cascadeOptions),
  optimistic: async (queryClient, { values, list }) =>
    Result.ok(await patchOrder(queryClient, values, list)),
  successTitle: () => "Order updated",
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update order. Please try again."),
  }),
});

export const setOrderPaidCommand = defineCommand({
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderId, paid }: { readonly orderId: string; readonly paid: boolean } & OnList) =>
    fillOrderPaid(orderId, paid),
  optimistic: async (queryClient, { orderId, paid, list }) =>
    Result.ok(await patchOrder(queryClient, { orderId, paid }, list)),
  successTitle: () => "Order updated",
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update Paid. Please try again."),
  }),
});

export const deleteOrdersCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderIds }: { readonly orderIds: Set<string> } & OnList) => deleteOrders(orderIds),
  optimistic: async (queryClient, { orderIds, list }) => {
    if (hasActiveFiltersOrSorting(list)) return Result.ok(null);

    const listKey = orders.list.key(list);
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<OrdersPage>(listKey);

    queryClient.setQueryData<OrdersPage>(listKey, (old) => {
      if (!old) return old;
      return {
        ...old,
        items: old.items.filter((order) => !orderIds.has(order.orderId)),
        totalCount: old.totalCount - orderIds.size,
      };
    });

    return Result.ok(() => {
      if (previous) queryClient.setQueryData<OrdersPage>(listKey, previous);
    });
  },
  successTitle: ({ orderIds }) =>
    orderIds.size === 1 ? "Order deleted" : `Successfully deleted ${orderIds.size} orders`,
  failureToast: () => ({ title: "Failed to delete order(s). Please try again." }),
});

function ordersFilled(count: number, field: OrderFill["field"]): string {
  const named = count === 1 ? "1 order" : `${count} orders`;
  if (field === "paid") return named;
  return count === 1 ? "1 order and its items" : `${named} and their items`;
}

export const fillOrdersCommand = defineCommand({
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    orderIds,
    fill,
  }: {
    readonly orderIds: readonly string[];
    readonly fill: OrderFill;
  }) => fillOrders(orderIds, fill),
  successTitle: ({ orderIds, fill }) =>
    `Filled ${FILL_FIELD[fill.field].label} on ${ordersFilled(orderIds.length, fill.field)}`,
  failureToast: messageAs("title", () => "Failed to fill orders"),
});

export const mergeOrdersCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    values,
    orderIds,
  }: {
    readonly values: NewOrder;
    readonly orderIds: Set<string>;
  } & OnList) => mergeOrders(values, orderIds),
  optimistic: async (queryClient, { orderIds, list }) => {
    if (hasActiveFiltersOrSorting(list)) return Result.ok(null);

    const listKey = orders.list.key(list);
    await queryClient.cancelQueries({ queryKey: listKey });
    const previous = queryClient.getQueryData<OrdersPage>(listKey);

    queryClient.setQueryData<OrdersPage>(listKey, (old) => {
      if (!old) return old;
      return { ...old, items: old.items.filter((order) => !orderIds.has(order.orderId)) };
    });

    return Result.ok(() => {
      if (previous) queryClient.setQueryData<OrdersPage>(listKey, previous);
    });
  },
  successTitle: ({ orderIds }) => `Successfully merged ${orderIds.size} orders into one!`,
  failureToast: () => ({ title: "Failed to merge orders. Please try again." }),
});

export const splitOrdersCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    values,
    collectionIds,
  }: {
    readonly values: NewOrder;
    readonly collectionIds: Set<string>;
  }) => splitOrders(values, collectionIds),
  successTitle: ({ collectionIds }) =>
    `Successfully moved ${collectionIds.size} items to a new order!`,
  failureToast: () => ({ title: "Failed to move items to a new order. Please try again." }),
});

export const editOrderItemCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ values }: { readonly values: CollectionItemFormValues } & OnList) =>
    updateCollectionItem(values),
  optimistic: async (queryClient, { values, list }) => {
    const itemOrderId = values.orderId;
    if (!itemOrderId) return Result.ok(null);

    await queryClient.cancelQueries({ queryKey: orderItemsOf(itemOrderId) });
    const previousOrderItems = queryClient.getQueriesData<Page<OrderItem>>({
      queryKey: orderItemsOf(itemOrderId),
    });

    let oldPrice: number | undefined;
    queryClient.setQueriesData<Page<OrderItem>>({ queryKey: orderItemsOf(itemOrderId) }, (old) => {
      if (!old) return old;
      return {
        ...old,
        items: old.items.map((item) => {
          if (item.id === values.id) {
            oldPrice = item.price;
            return { ...item, ...values };
          }
          return item;
        }),
      };
    });

    const priceChanged = oldPrice !== undefined && oldPrice !== values.price;
    const priceDelta = priceChanged ? values.price - (oldPrice as number) : 0;

    const orderDetailKey = orders.detail.key(itemOrderId);
    await queryClient.cancelQueries({ queryKey: orderDetailKey });
    const previousOrderDetail = queryClient.getQueryData<Order>(orderDetailKey);
    if (priceChanged) {
      queryClient.setQueryData<Order>(orderDetailKey, (old) =>
        old ? { ...old, total: old.total + priceDelta } : old,
      );
    }

    const listKey = orders.list.key(list);
    let previousOrders: OrdersPage | undefined;

    if (!hasActiveFiltersOrSorting(list) && priceChanged) {
      await queryClient.cancelQueries({ queryKey: listKey });
      previousOrders = queryClient.getQueryData<OrdersPage>(listKey);
      queryClient.setQueryData<OrdersPage>(listKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((order) =>
                order.orderId === itemOrderId
                  ? { ...order, total: order.total + priceDelta }
                  : order,
              ),
            }
          : old,
      );
    }

    return Result.ok(() => {
      for (const [queryKey, data] of previousOrderItems) {
        queryClient.setQueryData(queryKey, data);
      }
      if (previousOrders) {
        queryClient.setQueryData<OrdersPage>(listKey, previousOrders);
      }
      if (previousOrderDetail) {
        queryClient.setQueryData<Order>(orderDetailKey, previousOrderDetail);
      }
    });
  },
  successTitle: () => "Item updated",
  failureToast: () => ({ title: "Failed to update item. Please try again." }),
});

export const deleteOrderItemCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderId, itemId }: { readonly orderId: string; readonly itemId: string } & OnList) =>
    deleteOrderItem(orderId, itemId),
  optimistic: async (queryClient, { orderId, itemId, list }) => {
    await queryClient.cancelQueries({ queryKey: orderItemsOf(orderId) });
    const previousOrderItems = queryClient.getQueriesData<Page<OrderItem>>({
      queryKey: orderItemsOf(orderId),
    });

    let removedPrice = 0;
    queryClient.setQueriesData<Page<OrderItem>>({ queryKey: orderItemsOf(orderId) }, (old) => {
      if (!old) return old;
      const removedItem = old.items.find((item) => item.id === itemId);
      if (removedItem) removedPrice = removedItem.price;
      return {
        items: old.items.filter((item) => item.id !== itemId),
        totalCount: old.totalCount - 1,
      };
    });

    const orderDetailKey = orders.detail.key(orderId);
    await queryClient.cancelQueries({ queryKey: orderDetailKey });
    const previousOrderDetail = queryClient.getQueryData<Order>(orderDetailKey);
    queryClient.setQueryData<Order>(orderDetailKey, (old) =>
      old
        ? {
            ...old,
            total: old.total - removedPrice,
            itemCount: old.itemCount - 1,
          }
        : old,
    );

    const listKey = orders.list.key(list);
    let previousOrders: OrdersPage | undefined;

    if (!hasActiveFiltersOrSorting(list)) {
      await queryClient.cancelQueries({ queryKey: listKey });
      previousOrders = queryClient.getQueryData<OrdersPage>(listKey);
      queryClient.setQueryData<OrdersPage>(listKey, (old) =>
        old
          ? {
              ...old,
              items: old.items.map((order) =>
                order.orderId === orderId
                  ? {
                      ...order,
                      total: order.total - removedPrice,
                      itemCount: order.itemCount - 1,
                    }
                  : order,
              ),
            }
          : old,
      );
    }

    return Result.ok(() => {
      for (const [queryKey, data] of previousOrderItems) {
        queryClient.setQueryData(queryKey, data);
      }
      if (previousOrders) {
        queryClient.setQueryData<OrdersPage>(listKey, previousOrders);
      }
      if (previousOrderDetail) {
        queryClient.setQueryData<Order>(orderDetailKey, previousOrderDetail);
      }
    });
  },
  successTitle: () => "Item deleted",
  failureToast: () => ({ title: "Failed to delete item. Please try again." }),
});

export const deleteOrderItemsCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ collectionIds }: { readonly collectionIds: Set<string> }) =>
    deleteOrderItems(collectionIds),
  successTitle: ({ collectionIds }) =>
    collectionIds.size === 1 ? "Item deleted" : `Successfully deleted ${collectionIds.size} items`,
  failureToast: () => ({ title: "Failed to delete items. Please try again." }),
});

export const moveOrderItemsCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    targetOrderId,
    collectionIds,
    orderIds,
  }: {
    readonly targetOrderId: string;
    readonly collectionIds: Set<string>;
    readonly orderIds?: Set<string>;
  }) => moveItem(targetOrderId, collectionIds, orderIds),
  successTitle: ({ collectionIds }) =>
    collectionIds.size === 1 ? "Item moved" : `Successfully moved ${collectionIds.size} items`,
  failureToast: (_input, failure) => ({
    title:
      failure && MoveTargetGone.is(failure)
        ? failure.message
        : "Failed to move items. Please try again.",
  }),
});
