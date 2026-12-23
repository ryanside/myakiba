import { Result } from "better-result";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { call } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { onToday } from "@/hooks/use-today";
import { app } from "@/lib/treaty-client";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { cascadeToItems } from "@/lib/order-cascade";
import { MoveTargetGone } from "@/lib/errors/move-target-gone";
import type {
  BoardMove,
  CascadeOptions,
  EditedOrder,
  OrderDraft,
  NewOrder,
  OrderEdit,
  OrderFilters,
  OrderItemIdsQuery,
  OrderItemsQuery,
} from "@myakiba/contracts/orders/schema";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { Order, OrderedOrders, OrderItem } from "@myakiba/contracts/orders/types";
import type { OrderedList } from "@myakiba/contracts/shared/ordered-list";
import type { Page } from "@myakiba/contracts/shared/pagination";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { OrderStatus } from "@myakiba/contracts/shared/types";

/** An Order and the fields of it to write. A field left out keeps its saved value. */
export type OrderChange = OrderEdit & Pick<EditedOrder, "orderId">;

export type OrdersListInput = OrderFilters & { readonly today?: string };

export function getOrderIds(filters: OrdersListInput): Promise<Result<OrderedOrders, ApiFailure>> {
  const queryParams = {
    sort: filters.sort ?? "manual",
    order: filters.order ?? "desc",
    search: filters.search,
    shop: filters.shop,
    releaseDateStart: filters.releaseDateStart,
    releaseDateEnd: filters.releaseDateEnd,
    shipMethod: filters.shipMethod,
    orderDateStart: filters.orderDateStart,
    orderDateEnd: filters.orderDateEnd,
    payDateStart: filters.payDateStart,
    payDateEnd: filters.payDateEnd,
    expenseDateStart: filters.expenseDateStart,
    expenseDateEnd: filters.expenseDateEnd,
    shipDateStart: filters.shipDateStart,
    shipDateEnd: filters.shipDateEnd,
    colDateStart: filters.colDateStart,
    colDateEnd: filters.colDateEnd,
    status: filters.status,
    paid: filters.paid,
    overdue: filters.overdue,
    today: filters.today,
    totalMin: filters.totalMin,
    totalMax: filters.totalMax,
    paidItemsMin: filters.paidItemsMin,
    shippingFeeMin: filters.shippingFeeMin,
    shippingFeeMax: filters.shippingFeeMax,
  };

  return call(app.api.orders.ids.get({ query: queryParams }), {
    fallback: "Failed to get orders",
    empty: "Failed to get orders",
  });
}

export function getOrderRows(
  ids: readonly string[],
): Promise<Result<readonly Order[], ApiFailure>> {
  return call(app.api.orders.rows.get({ query: { ids: [...ids] } }), {
    fallback: "Failed to get orders",
    empty: "Failed to get orders",
  });
}

type OrdersClient = ReturnType<typeof app.api.orders>;
export type OrderItemRelease = NonNullable<
  Awaited<ReturnType<OrdersClient["item-releases"]["get"]>>["data"]
>[number];

export function getOrderItemReleases(
  orderId: string,
): Promise<Result<readonly OrderItemRelease[], ApiFailure>> {
  return call(app.api.orders({ orderId })["item-releases"].get(), {
    fallback: "Failed to get order item releases",
    empty: "Failed to get order item releases",
  });
}

const ITEMS_LOAD_FAILED = {
  fallback: "Failed to get order items",
  empty: "Failed to get order items",
} as const;

export function getOrderItems(
  orderId: string,
  query: OrderItemsQuery,
): Promise<Result<Page<OrderItem>, ApiFailure>> {
  return call(app.api.orders({ orderId }).items.get({ query }), ITEMS_LOAD_FAILED);
}

export function getOrderItemIds(
  orderId: string,
  query: OrderItemIdsQuery,
): Promise<Result<OrderedList<OrderItem>, ApiFailure>> {
  return call(app.api.orders({ orderId }).items.ids.get({ query }), ITEMS_LOAD_FAILED);
}

export function getOrderItemRows(
  orderId: string,
  ids: readonly string[],
): Promise<Result<readonly OrderItem[], ApiFailure>> {
  return call(
    app.api.orders({ orderId }).items.rows.get({ query: { ids: [...ids] } }),
    ITEMS_LOAD_FAILED,
  );
}

export function getMergeDraft(
  orderIds: readonly string[],
): Promise<Result<OrderDraft, ApiFailure>> {
  return call(app.api.orders["merge-draft"].post({ orderIds: [...orderIds] }), {
    fallback: "Couldn't load the orders to merge.",
    empty: "Couldn't load the orders to merge.",
  });
}

export function getNewOrderDraft(
  collectionIds: readonly string[],
): Promise<Result<OrderDraft, ApiFailure>> {
  return call(app.api.orders["new-order-draft"].post({ collectionIds: [...collectionIds] }), {
    fallback: "Couldn't load the selected items.",
    empty: "Couldn't load the selected items.",
  });
}

export function mergeOrders(values: NewOrder, orderIds: Set<string>) {
  return call(app.api.orders.merge.post({ orderIds: [...orderIds], newOrder: values }), {
    fallback: "Failed to merge orders",
  });
}

export function splitOrders(values: NewOrder, collectionIds: ReadonlySet<string>) {
  return call(app.api.orders.split.post({ collectionIds: [...collectionIds], newOrder: values }), {
    fallback: "Failed to split orders",
  });
}

export function editOrder({ orderId, ...edited }: OrderChange, cascadeOptions: CascadeOptions) {
  return call(app.api.orders({ orderId }).put({ order: edited, cascadeOptions }, onToday()), {
    fallback: "Failed to edit order",
  });
}

export function moveOrders(move: PositionOrderInput) {
  return call(app.api.orders.order.put(move), { fallback: "Failed to move orders" });
}

export function arrangeOrderItems({
  orderId,
  ...move
}: PositionOrderInput & { readonly orderId: string }) {
  return call(app.api.orders({ orderId }).items.order.put(move), {
    fallback: "Failed to move items",
  });
}

export function deleteOrders(orderIds: Set<string>) {
  return call(
    app.api.orders.delete({
      orderIds: [...orderIds],
    }),
    { fallback: "Failed to delete orders" },
  );
}

export function fillOrders(orderIds: readonly string[], fill: OrderFill) {
  return call(app.api.orders.fill.put({ orderIds: [...orderIds], fill }, onToday()), {
    fallback: "Failed to fill orders",
  });
}

export function deleteOrderItem(orderId: string, collectionId: string) {
  return call(app.api.orders({ orderId }).items({ collectionId }).delete(), {
    fallback: "Failed to delete order item",
  });
}

export function deleteOrderItems(collectionIds: Set<string>) {
  return call(
    app.api.orders.items.delete({
      collectionIds: [...collectionIds],
    }),
    { fallback: "Failed to delete order items" },
  );
}

export function moveItem(
  targetOrderId: string,
  collectionIds: ReadonlySet<string>,
  orderIds?: ReadonlySet<string>,
) {
  const moveItemPayload = {
    targetOrderId,
    collectionIds: [...collectionIds],
    orderIds: [...(orderIds ?? [])],
  };

  return call(app.api.orders["move-items"].put(moveItemPayload), {
    fallback: "Failed to move items",
  }).then(
    Result.mapError((failure) =>
      ApiNotFound.is(failure)
        ? new MoveTargetGone({ message: failure.body === undefined ? "" : String(failure.body) })
        : failure,
    ),
  );
}

export const ORDER_LOAD_FAILED = "Couldn't load this order. Check your connection and try again.";

export function getOrder(orderId: string): Promise<Result<Order, ApiFailure>> {
  return call(app.api.orders({ orderId }).get(), {
    fallback: ORDER_LOAD_FAILED,
    empty: "Failed to get order",
  });
}

export function updateOrderStatus(orderId: string, status: OrderStatus) {
  return call(
    app.api
      .orders({ orderId })
      .put({ order: { status }, cascadeOptions: cascadeToItems(["status"]) }, onToday()),
    { fallback: "Failed to update order status. Please try again." },
  );
}

/** Moves a card to another column of the Dashboard board, beside another card. */
export function moveOrderOnBoard(orderId: string, move: BoardMove) {
  return call(app.api.orders({ orderId })["board-move"].put(move, onToday()), {
    fallback: "Failed to move order. Please try again.",
  });
}

export function fillOrderPaid(orderId: string, paid: boolean) {
  return call(
    app.api.orders.fill.put(
      { orderIds: [orderId], fill: { field: "paid", value: paid } },
      onToday(),
    ),
    {
      fallback: "Failed to update Paid. Please try again.",
    },
  );
}

export type OrderDateField =
  | "releaseDate"
  | "orderDate"
  | "paymentDate"
  | "shippingDate"
  | "collectionDate";

export type OrderDateChange =
  | { readonly field: "releaseDate"; readonly date: ReleaseDate | null }
  | { readonly field: Exclude<OrderDateField, "releaseDate">; readonly date: string | null };

export function updateOrderDate(orderId: string, change: OrderDateChange) {
  return call(
    app.api.orders({ orderId }).put(
      {
        order:
          change.field === "releaseDate"
            ? { releaseDate: change.date }
            : { [change.field]: change.date },
        cascadeOptions: cascadeToItems([change.field]),
      },
      onToday(),
    ),
    { fallback: "Failed to update order date" },
  );
}
