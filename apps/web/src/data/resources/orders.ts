import { replaceEqualDeep, useIsMutating, useQueryClient } from "@tanstack/react-query";
import type { Mutation, QueryClient } from "@tanstack/react-query";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type {
  CascadeOptions,
  NewOrder,
  OrderItemsQuery,
  OrdersPageSearch,
} from "@myakiba/contracts/orders/schema";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { Order, OrderItem } from "@myakiba/contracts/orders/types";
import type { Page } from "@myakiba/contracts/shared/pagination";
import { shownMessageOf } from "../api";
import type { ApiFailure } from "../api";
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
  getOrderIds,
  getOrderItems,
  getOrderRows,
  getMergeDraft,
  getNewOrderDraft,
  mergeOrders,
  moveItem,
  splitOrders,
  fillOrderPaid,
} from "@/queries/orders";
import type { OrderChange, OrdersListInput } from "@/queries/orders";
import { Result } from "better-result";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { useCallback, useRef, useSyncExternalStore } from "react";
import { MoveTargetGone } from "@/lib/errors/move-target-gone";
import { FILL_FIELD } from "@/lib/fill-fields";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, messageAs, rootedRead } from "../client";
import type { Rollback } from "../client";
import { batchedLoad, dropIds, KEPT_FOR_BACK_MS } from "../ordered-list";

const orderKey = (orderId: string) => ["order", orderId] as const;
const ORDER_IDS_KEY = ["orders", "ids"] as const;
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

/** What an Order's row or tile says when it fails to load. */
export const ORDER_ROW_FAILED = "Couldn't load this order.";

export const orders = {
  /** The id of every match in order. The rows that come with it fill the first rows' own reads. */
  ids: rootedRead("orders", {
    key: (filters: OrdersListInput) => [...ORDER_IDS_KEY, filters] as const,
    load: async (filters, context) => {
      const answered = await getOrderIds(filters);
      return answered.map(({ head, ...ordered }) => {
        // A write stops the reads that started before it saved, and their rows are older than it.
        if (!context.signal.aborted) {
          for (const order of head) context.client.setQueryData(orderKey(order.orderId), order);
        }
        return ordered;
      });
    },
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
  }),
  /** One Order of a list. Rows asked for together load in one request. */
  row: rootedRead<"orders", string, Order, ApiFailure>("orders", {
    key: orderKey,
    load: batchedLoad({
      load: getOrderRows,
      idOf: (order: Order) => order.orderId,
      gone: () => new ApiNotFound({ body: undefined, message: "Order not found" }),
    }),
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
    retry: (failures, error) => failures < 3 && !ApiNotFound.is(error),
  }),
  /** The Order its own page shows. It shares the row's cache, so an edit shows on both. */
  detail: rootedRead("orders", {
    key: orderKey,
    load: getOrder,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  items: rootedRead("orders", {
    key: ({ orderId, query }: { readonly orderId: string; readonly query: OrderItemsQuery }) =>
      [...orderItemsOf(orderId), query] as const,
    load: ({ orderId, query }) => getOrderItems(orderId, query),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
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

const feesOf = ({ shippingFee, taxes, duties, tariffs, miscFees }: Order): number =>
  shippingFee + taxes + duties + tariffs + miscFees;

function withChange(order: Order, change: OrderChange): Order {
  const changed = { ...order, ...change };
  return { ...changed, total: order.total + feesOf(changed) - feesOf(order) };
}

/** Puts a saved change on the cached Order, so it still shows if the refetch fails. */
function confirmOrder(queryClient: QueryClient, change: OrderChange): void {
  queryClient.setQueryData<Order>(
    orderKey(change.orderId),
    (order) => order && withChange(order, change),
  );
}

/**
 * Shows an Order Item's write on its Order before the server answers. What puts it back takes only
 * this change out, so an Order edit saved meanwhile stays.
 */
async function addToOrder(
  queryClient: QueryClient,
  orderId: string,
  { total, itemCount = 0 }: { readonly total: number; readonly itemCount?: number },
): Promise<Rollback> {
  const queryKey = orderKey(orderId);
  await Promise.all([
    queryClient.cancelQueries({ queryKey }),
    queryClient.cancelQueries({ queryKey: ORDER_IDS_KEY }),
  ]);
  const add = (sign: 1 | -1) =>
    queryClient.setQueryData<Order>(
      queryKey,
      (order) =>
        order && {
          ...order,
          total: order.total + sign * total,
          itemCount: order.itemCount + sign * itemCount,
        },
    );
  add(1);
  return () => add(-1);
}

/**
 * Every Order edit, Paid change and Order Fill in the tab, so the last one made is the last one
 * saved. A pending edit in it is the only place an unsaved Order edit lives: the cache holds what
 * the server confirmed.
 */
export const ORDER_EDITS = "order-edits";

const isOrderEdit = ({ options }: Mutation) => options.scope?.id === ORDER_EDITS;

/** Whether an Order edit is saving or waits its turn, so a draft read from the server must wait too. */
export const useOrderEditsUnsaved = () => useIsMutating({ predicate: isOrderEdit }) > 0;

/** The input of an Order edit or of a Paid change. The queue's other writes have neither shape. */
type WaitingInput = {
  readonly values?: OrderChange;
  readonly orderId?: string;
  readonly paid?: boolean;
};

/**
 * Puts the edits an Order still waits to save on the Order the server confirmed, oldest first, so
 * a page shows, and an editor opens on, what the collector last chose. It reads the queue itself:
 * `useMutationState` reports an edit a moment late, and the closed editor would show the old value.
 */
export function useWaitingEdits(): (confirmed: Order) => Order {
  const queue = useQueryClient().getMutationCache();
  const waiting = useRef<readonly WaitingInput[]>([]);
  const inputs = useSyncExternalStore(
    useCallback((changed) => queue.subscribe(changed), [queue]),
    () => {
      const pending = queue
        .findAll({ status: "pending", predicate: isOrderEdit })
        .map(({ state }) => state.variables as WaitingInput);
      waiting.current = replaceEqualDeep(waiting.current, pending);
      return waiting.current;
    },
  );
  return useCallback(
    (confirmed) =>
      inputs.reduce((order, { values, orderId = "", paid }) => {
        const change = paid === undefined ? values : { orderId, paid };
        return change?.orderId === order.orderId ? withChange(order, change) : order;
      }, confirmed),
    [inputs],
  );
}

export const editOrderCommand = defineCommand({
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  persist: ({
    values,
    cascadeOptions,
  }: {
    readonly values: OrderChange;
    readonly cascadeOptions: CascadeOptions;
  }) => editOrder(values, cascadeOptions),
  saved: async (queryClient, { values }) => confirmOrder(queryClient, values),
  successTitle: () => "Order updated",
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update order. Please try again."),
  }),
});

export const setOrderPaidCommand = defineCommand({
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  persist: ({ orderId, paid }: { readonly orderId: string; readonly paid: boolean }) =>
    fillOrderPaid(orderId, paid),
  saved: async (queryClient, { orderId, paid }) => confirmOrder(queryClient, { orderId, paid }),
  successTitle: () => "Order updated",
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update Paid. Please try again."),
  }),
});

export const deleteOrdersCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderIds }: { readonly orderIds: Set<string> }) => deleteOrders(orderIds),
  optimistic: async (queryClient, { orderIds }) =>
    Result.ok(await dropIds(queryClient, ORDER_IDS_KEY, orderIds)),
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
  persist: ({ values, orderIds }: { readonly values: NewOrder; readonly orderIds: Set<string> }) =>
    mergeOrders(values, orderIds),
  optimistic: async (queryClient, { orderIds }) =>
    Result.ok(await dropIds(queryClient, ORDER_IDS_KEY, orderIds)),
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
  persist: ({ values }: { readonly values: CollectionItemFormValues }) =>
    updateCollectionItem(values),
  optimistic: async (queryClient, { values }) => {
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

    const restoreOrder = await addToOrder(queryClient, itemOrderId, { total: priceDelta });

    return Result.ok(() => {
      for (const [queryKey, data] of previousOrderItems) {
        queryClient.setQueryData(queryKey, data);
      }
      restoreOrder();
    });
  },
  successTitle: () => "Item updated",
  failureToast: () => ({ title: "Failed to update item. Please try again." }),
});

export const deleteOrderItemCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderId, itemId }: { readonly orderId: string; readonly itemId: string }) =>
    deleteOrderItem(orderId, itemId),
  optimistic: async (queryClient, { orderId, itemId }) => {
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

    const restoreOrder = await addToOrder(queryClient, orderId, {
      total: -removedPrice,
      itemCount: -1,
    });

    return Result.ok(() => {
      for (const [queryKey, data] of previousOrderItems) {
        queryClient.setQueryData(queryKey, data);
      }
      restoreOrder();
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
