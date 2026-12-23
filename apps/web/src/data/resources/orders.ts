import { useIsMutating } from "@tanstack/react-query";
import type { Mutation, QueryClient } from "@tanstack/react-query";
import type {
  CascadeOptions,
  NewOrder,
  OrderItemIdsQuery,
  OrderItemsQuery,
  OrdersPageSearch,
} from "@myakiba/contracts/orders/schema";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { Order, OrderItem } from "@myakiba/contracts/orders/types";
import type { Page } from "@myakiba/contracts/shared/pagination";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { shownMessageOf } from "../api";
import type { ApiFailure } from "../api";
import { releaseMonthRange } from "@/lib/release-month";
import { updateCollectionItem } from "@/queries/collection";
import {
  arrangeOrderItems,
  deleteOrderItem,
  deleteOrderItems,
  deleteOrders,
  editOrder,
  fillOrders,
  getOrder,
  getOrderItemReleases,
  getOrderIds,
  getOrderItemIds,
  getOrderItemRows,
  getOrderItems,
  getOrderRows,
  getMergeDraft,
  getNewOrderDraft,
  mergeOrders,
  moveItem,
  moveOrders,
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
import { confirmItemEdit, ITEM_EDITS, withItemEdits } from "../item-edits";
import type { ItemEdit } from "../item-edits";
import { dropIds, KEPT_FOR_BACK_MS, loadOrdered, rowsById } from "../ordered-list";
import { layEdit, patchCached, patchUntilRead } from "../row-edit";
import { useWaitingInputs, waitingInputs } from "../waiting-inputs";
import { manualOrderCommand } from "../manual-order";
import { isManual } from "@/lib/filters";

const orderKey = (orderId: string) => ["order", orderId] as const;
export const ORDER_IDS_KEY = ["orders", "ids"] as const;
const itemPagesKey = (orderId: string) => ["orderItems", orderId, "page"] as const;
export const itemIdsKey = (orderId: string) => ["orderItems", orderId, "ids"] as const;
const itemRowKey = (orderId: string, id: string) => ["orderItems", orderId, "row", id] as const;

export const ORDER_ITEM_PAGE_SIZE = 12;
const FIRST_ORDER_ITEMS_PAGE = { pageIndex: 0, pageSize: ORDER_ITEM_PAGE_SIZE } as const;

/** The filters and sort a list of Orders is read with. Manual Order is one list however it is asked for. */
export function ordersListInput(
  { releaseMonth, sort, order, ...rest }: OrdersPageSearch,
  today: string,
): OrdersListInput {
  const search = isManual(sort) ? rest : { ...rest, sort, order };
  const filters = search.overdue === true ? { ...search, today } : search;
  if (releaseMonth === undefined) return filters;
  const { start, end } = releaseMonthRange(releaseMonth, today);
  return { ...filters, releaseDateStart: start, releaseDateEnd: end };
}

type ItemSort = { readonly id: string; readonly desc: boolean };

export function orderItemsInput(
  orderId: string,
  {
    pageIndex,
    pageSize,
  }: { readonly pageIndex: number; readonly pageSize: number } = FIRST_ORDER_ITEMS_PAGE,
  sort?: ItemSort,
) {
  return {
    orderId,
    query: {
      limit: pageSize,
      offset: pageIndex * pageSize,
      ...orderItemIdsInput(orderId, sort).query,
    } satisfies OrderItemsQuery,
  };
}

export function orderItemIdsInput(orderId: string, sort?: ItemSort) {
  return {
    orderId,
    query: {
      sort: (sort?.id as OrderItemsQuery["sort"] | undefined) ?? "manual",
      order: sort?.desc === false ? "asc" : "desc",
    } satisfies OrderItemIdsQuery,
  };
}

/** What an Order's row or tile says when it fails to load. */
export const ORDER_ROW_FAILED = "Couldn't load this order.";

export const orders = {
  /** The id of every match in order. The rows that come with it fill the first rows' own reads. */
  ids: rootedRead("orders", {
    key: (filters: OrdersListInput) => [...ORDER_IDS_KEY, filters] as const,
    load: (filters, context) =>
      loadOrdered(getOrderIds(filters), context, ({ orderId }: Order) => orderKey(orderId)),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
  }),
  /** One Order of a list. Rows asked for together load in one request. */
  row: rootedRead<"orders", string, Order, ApiFailure>("orders", {
    key: orderKey,
    ...rowsById(getOrderRows, ({ orderId }) => orderId, "Order not found"),
  }),
  /** The Order its own page shows. It shares the row's cache, so an edit shows on both. */
  detail: rootedRead("orders", {
    key: orderKey,
    load: getOrder,
    staleTime: 1000 * 60 * 5,
    gcTime: KEPT_FOR_BACK_MS,
    retry: false,
  }),
  /** One page of an Order's items, for its expanded row on the Orders page. */
  items: rootedRead("orders", {
    key: ({ orderId, query }: { readonly orderId: string; readonly query: OrderItemsQuery }) =>
      [...itemPagesKey(orderId), query] as const,
    load: ({ orderId, query }) => getOrderItems(orderId, query),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
  }),
  /** The id of every item of an Order in order, for the Order's own page. */
  itemIds: rootedRead("orders", {
    key: ({ orderId, query }: { readonly orderId: string; readonly query: OrderItemIdsQuery }) =>
      [...itemIdsKey(orderId), query] as const,
    load: ({ orderId, query }, context) =>
      loadOrdered(getOrderItemIds(orderId, query), context, ({ id }: OrderItem) =>
        itemRowKey(orderId, id),
      ),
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

/** What an Order Item's row says when it fails to load. */
export const ORDER_ITEM_ROW_FAILED = "Couldn't load this item.";

/** One item of this Order, by id. Keep the read, because its requests share batches through it. */
export const orderItemRowRead = (orderId: string) =>
  rootedRead<"orders", string, OrderItem, ApiFailure>("orders", {
    key: (id) => itemRowKey(orderId, id),
    ...rowsById(
      (ids) => getOrderItemRows(orderId, ids),
      ({ id }) => id,
      "Order item not found",
    ),
  });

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
  patchCached<Order>(queryClient, orderKey(change.orderId), (order) => withChange(order, change));
}

/** Stops the reads that could put back the Order an Order Item's write is about to change. */
const cancelOrderReads = (queryClient: QueryClient, orderId: string) =>
  Promise.all([
    queryClient.cancelQueries({ queryKey: orderKey(orderId) }),
    queryClient.cancelQueries({ queryKey: ORDER_IDS_KEY }),
  ]);

/** Stops the reads that could put back an Order Item a write is about to change. */
const cancelItemReads = (queryClient: QueryClient, orderId: string, id: string) =>
  Promise.all(
    [itemPagesKey(orderId), itemIdsKey(orderId), itemRowKey(orderId, id)].map((queryKey) =>
      queryClient.cancelQueries({ queryKey }),
    ),
  );

/**
 * The price an Order's list shows for an item, by the last read that holds it, with `edits` on it.
 * None once it is removed.
 */
function shownPrice(
  queryClient: QueryClient,
  orderId: string,
  id: string,
  edits = waitingInputs<ItemEdit>(queryClient, ITEM_EDITS),
): number | undefined {
  const isListed = queryClient
    .getQueriesData<{ readonly ids: readonly string[] }>({ queryKey: itemIdsKey(orderId) })
    .some(([, list]) => list?.ids.includes(id));
  const rowKey = itemRowKey(orderId, id);
  const row = isListed ? queryClient.getQueryData<OrderItem>(rowKey) : undefined;
  const pages = queryClient.getQueriesData<Page<OrderItem>>({ queryKey: itemPagesKey(orderId) });
  const shown = [
    { queryKey: rowKey, item: row },
    ...pages.map(([queryKey, page]) => ({
      queryKey,
      item: page?.items.find((item) => item.id === id),
    })),
  ]
    .flatMap(({ queryKey, item }) =>
      item ? [{ item, readAt: queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? 0 }] : [],
    )
    .toSorted((a, b) => b.readAt - a.readAt);
  return shown[0] && withItemEdits(shown[0].item, edits).price;
}

/** Adds to an Order's total and item count. */
const adding =
  (total: number, itemCount = 0) =>
  (order: Order): Order => ({
    ...order,
    total: order.total + total,
    itemCount: order.itemCount + itemCount,
  });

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
 * a page shows, and an editor opens on, what the collector last chose.
 */
export function useWaitingEdits(): (confirmed: Order) => Order {
  const inputs = useWaitingInputs<WaitingInput>(ORDER_EDITS);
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

export const ORDER_MOVES = "order-moves";

export const moveOrdersCommand = manualOrderCommand({
  queue: ORDER_MOVES,
  families: ["orders", "dashboard"],
  lists: () => [ORDER_IDS_KEY, ["dashboard"]],
  arranged: () => [...ORDER_IDS_KEY, {}],
  persist: moveOrders,
  failureTitle: "Failed to move orders",
});

export const ORDER_ITEM_MOVES = "order-item-moves";

export type OrderItemsMove = PositionOrderInput & { readonly orderId: string };

export const arrangeOrderItemsCommand = manualOrderCommand({
  queue: ORDER_ITEM_MOVES,
  families: ["orders"],
  lists: ({ orderId }: OrderItemsMove) => [itemPagesKey(orderId), itemIdsKey(orderId)],
  arranged: ({ orderId }) => orders.itemIds.key(orderItemIdsInput(orderId)),
  persist: arrangeOrderItems,
  failureTitle: "Failed to move items",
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
  name: ITEM_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  persist: ({ change }: ItemEdit & { readonly orderId: string }) => updateCollectionItem(change),
  // Its row shows the edit while it waits, so only the Order's total is patched here.
  optimistic: async (queryClient, edit) => {
    const { orderId, change } = edit;
    const { id, price } = change;
    if (price === undefined) return Result.ok(null);
    await cancelOrderReads(queryClient, orderId);

    // The total counts only the edits made on this Order, not one that waits on Collection.
    const waiting = waitingInputs<ItemEdit & { readonly orderId?: string }>(
      queryClient,
      ITEM_EDITS,
    ).filter((waits) => waits.orderId === orderId);
    const older = waiting.slice(0, waiting.indexOf(edit));
    const oldPrice = shownPrice(queryClient, orderId, id, older);
    if (oldPrice === undefined) return Result.ok(null);

    // The total can be read when the items are not, so it keeps its own count of the unsaved prices.
    const counted = layEdit(queryClient, orderKey(orderId), { id, price }, { id, price: oldPrice });
    const undoTotal = patchUntilRead(
      queryClient,
      orderKey(orderId),
      adding(price - counted.before.price),
    );
    return Result.ok(() => {
      const before = counted.takeOff();
      // An item removed meanwhile took its price out of the total with it.
      if (before.price === undefined || shownPrice(queryClient, orderId, id) === undefined) return;
      undoTotal(adding(before.price - price));
    });
  },
  saved: async (queryClient, edit) => confirmItemEdit(queryClient, edit),
  successTitle: () => "Item updated",
  failureToast: () => ({ title: "Failed to update item. Please try again." }),
});

export const deleteOrderItemCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ orderId, itemId }: { readonly orderId: string; readonly itemId: string }) =>
    deleteOrderItem(orderId, itemId),
  optimistic: async (queryClient, { orderId, itemId }) => {
    await Promise.all([
      cancelItemReads(queryClient, orderId, itemId),
      cancelOrderReads(queryClient, orderId),
    ]);

    const removedPrice = shownPrice(queryClient, orderId, itemId) ?? 0;
    const undoPages = queryClient
      .getQueriesData<Page<OrderItem>>({ queryKey: itemPagesKey(orderId) })
      .map(([queryKey, cached]) => {
        const place = cached?.items.findIndex(({ id }) => id === itemId) ?? -1;
        const removed = cached?.items[place];
        const undoPage = patchUntilRead<Page<OrderItem>>(queryClient, queryKey, (page) => ({
          items: page.items.filter(({ id }) => id !== itemId),
          totalCount: page.totalCount - 1,
        }));
        return () =>
          undoPage((page) => ({
            items: removed ? page.items.toSpliced(place, 0, removed) : page.items,
            totalCount: page.totalCount + 1,
          }));
      });
    const showId = await dropIds(queryClient, itemIdsKey(orderId), new Set([itemId]));
    const undoTotal = patchUntilRead(queryClient, orderKey(orderId), adding(-removedPrice, -1));

    return Result.ok(() => {
      showId();
      for (const undoPage of undoPages) undoPage();
      // An edit of the item that failed meanwhile shows its old price again.
      undoTotal(adding(shownPrice(queryClient, orderId, itemId) ?? removedPrice, 1));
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
