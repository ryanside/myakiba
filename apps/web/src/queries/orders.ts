import type { Result } from "better-result";
import type { ReleaseDate } from "@myakiba/contracts/shared/release-date";
import { call, dataOf } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { createOnce } from "@/data/create-once";
import { onToday } from "@/hooks/use-today";
import { app } from "@/lib/treaty-client";
import { cascadeToItems } from "@/lib/order-cascade";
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

export type OrderChange = OrderEdit & Pick<EditedOrder, "orderId">;

export type OrdersListInput = OrderFilters & { readonly today?: string };

export function getOrderIds(filters: OrdersListInput): Promise<Result<OrderedOrders, ApiFailure>> {
  const { sort = "manual", order = "desc" } = filters;
  return dataOf(
    app.api.orders.ids.get({ query: { ...filters, sort, order } }),
    "Failed to get orders",
  );
}

export function getOrderRows(
  ids: readonly string[],
): Promise<Result<readonly Order[], ApiFailure>> {
  return dataOf(app.api.orders.rows.get({ query: { ids: [...ids] } }), "Failed to get orders");
}

type OrdersClient = ReturnType<typeof app.api.orders>;
export type OrderItemRelease = NonNullable<
  Awaited<ReturnType<OrdersClient["item-releases"]["get"]>>["data"]
>[number];

export function getOrderItemReleases(
  orderId: string,
): Promise<Result<readonly OrderItemRelease[], ApiFailure>> {
  return dataOf(
    app.api.orders({ orderId })["item-releases"].get(),
    "Failed to get order item releases",
  );
}

const ITEMS_LOAD_FAILED = "Failed to get order items";

export function getOrderItems(
  orderId: string,
  query: OrderItemsQuery,
): Promise<Result<Page<OrderItem>, ApiFailure>> {
  return dataOf(app.api.orders({ orderId }).items.get({ query }), ITEMS_LOAD_FAILED);
}

export function getOrderItemIds(
  orderId: string,
  query: OrderItemIdsQuery,
): Promise<Result<OrderedList<OrderItem>, ApiFailure>> {
  return dataOf(app.api.orders({ orderId }).items.ids.get({ query }), ITEMS_LOAD_FAILED);
}

export function getOrderItemRows(
  orderId: string,
  ids: readonly string[],
): Promise<Result<readonly OrderItem[], ApiFailure>> {
  return dataOf(
    app.api.orders({ orderId }).items.rows.get({ query: { ids: [...ids] } }),
    ITEMS_LOAD_FAILED,
  );
}

export function getMergeDraft(
  orderIds: readonly string[],
): Promise<Result<OrderDraft, ApiFailure>> {
  return dataOf(
    app.api.orders["merge-draft"].post({ orderIds: [...orderIds] }),
    "Couldn't load the orders to merge.",
  );
}

export function getNewOrderDraft(
  collectionIds: readonly string[],
): Promise<Result<OrderDraft, ApiFailure>> {
  return dataOf(
    app.api.orders["new-order-draft"].post({ collectionIds: [...collectionIds] }),
    "Couldn't load the selected items.",
  );
}

export function mergeOrders(values: NewOrder, orderIds: Set<string>) {
  return splitOnce.forgetAfter(
    call(app.api.orders.merge.post({ orderIds: [...orderIds], newOrder: values }), {
      fallback: "Failed to merge orders",
    }),
  );
}

const splitOnce = createOnce((split: Parameters<typeof app.api.orders.split.post>[0]) =>
  call(app.api.orders.split.post(split), { fallback: "Failed to split orders" }),
);

export function splitOrders(values: NewOrder, collectionIds: ReadonlySet<string>) {
  return splitOnce({ collectionIds: [...collectionIds], newOrder: values });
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
  return splitOnce.forgetAfter(
    call(
      app.api.orders.delete({
        orderIds: [...orderIds],
      }),
      { fallback: "Failed to delete orders" },
    ),
  );
}

export function fillOrders(orderIds: readonly string[], fill: OrderFill) {
  return call(app.api.orders.fill.put({ orderIds: [...orderIds], fill }, onToday()), {
    fallback: "Failed to fill orders",
  });
}

export function deleteOrderItem(orderId: string, collectionId: string) {
  return splitOnce.forgetAfter(
    call(app.api.orders({ orderId }).items({ collectionId }).delete(), {
      fallback: "Failed to delete order item",
    }),
  );
}

export function deleteOrderItems(collectionIds: Set<string>) {
  return splitOnce.forgetAfter(
    call(
      app.api.orders.items.delete({
        collectionIds: [...collectionIds],
      }),
      { fallback: "Failed to delete order items" },
    ),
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

  return splitOnce.forgetAfter(
    call(app.api.orders["move-items"].put(moveItemPayload), {
      fallback: "Failed to move items",
    }),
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
