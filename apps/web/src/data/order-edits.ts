import type { QueryClient } from "@tanstack/react-query";
import type { Order } from "@myakiba/contracts/orders/types";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { useCallback } from "react";
import type { OrderChange, OrderDateChange } from "@/queries/orders";
import { patchCached } from "./row-edit";
import { useInputsSinceOldestWaiting } from "./waiting-inputs";

export const ORDER_EDITS = "order-edits";

export const orderKey = (orderId: string) => ["order", orderId] as const;

/** A write in `ORDER_EDITS`: an edit, a card's new place, or a fill or delete of several Orders. */
export type OrderWrite =
  | { readonly values: OrderChange }
  | { readonly orderId: string; readonly paid: boolean }
  | { readonly orderId: string; readonly status: OrderStatus }
  | { readonly orderId: string; readonly change: OrderDateChange }
  | { readonly orderId: string; readonly above: readonly string[] }
  | { readonly orderIds: Iterable<string> };

export function shownChange(write: OrderWrite): OrderChange | null {
  if ("orderIds" in write) return null;
  if ("values" in write) return write.values;
  const { orderId } = write;
  if ("paid" in write) return { orderId, paid: write.paid };
  if ("status" in write) return { orderId, status: write.status };
  if ("change" in write) return { orderId, [write.change.field]: write.change.date };
  return { orderId };
}

const FEES = ["shippingFee", "taxes", "duties", "tariffs", "miscFees"] as const;
type Totaled = Pick<Order, "orderId" | "total" | (typeof FEES)[number]>;

export function withWrite<Copy extends Totaled>(order: Copy, write: OrderWrite): Copy {
  const change = shownChange(write);
  if (change?.orderId !== order.orderId) return order;
  // During a rollback an older server answers cards without fees. Their total waits for the next read.
  const added = FEES.map((fee) => (fee in order ? (change[fee] ?? order[fee]) - order[fee] : 0));
  return { ...order, ...change, total: added.reduce((total, fee) => total + fee, order.total) };
}

export function useWaitingEdits(): (confirmed: Order) => Order {
  const writes = useInputsSinceOldestWaiting<OrderWrite>(ORDER_EDITS);
  return useCallback((confirmed) => writes.reduce(withWrite, confirmed), [writes]);
}

export function confirmOrder(queryClient: QueryClient, write: OrderWrite): void {
  const orderId = shownChange(write)?.orderId;
  if (orderId === undefined) return;
  patchCached<Order>(queryClient, orderKey(orderId), (order) => withWrite(order, write));
}
