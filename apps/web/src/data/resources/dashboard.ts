import type { QueryClient } from "@tanstack/react-query";
import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { shownMessageOf } from "../api";
import { getDashboard, getMonthlyDashboard } from "@/queries/dashboard";
import type { MonthlyData } from "@/queries/dashboard";
import {
  fillOrderPaid,
  moveOrderOnBoard,
  updateOrderDate,
  updateOrderStatus,
} from "@/queries/orders";
import type { OrderDateChange } from "@/queries/orders";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, rootedRead } from "../client";
import { patchCached } from "../row-edit";
import { confirmOrder, ORDER_EDITS, shownChange, withWrite } from "../order-edits";
import type { OrderWrite } from "../order-edits";

type Month = { readonly month: number; readonly year: number };

export const dashboard = {
  overview: rootedRead("dashboard", {
    key: () => ["dashboard"] as const,
    load: getDashboard,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  monthly: rootedRead("dashboard", {
    key: ({ month, year }: Month) => ["dashboard", "monthly", month, year] as const,
    load: ({ month, year }) => getMonthlyDashboard(month, year),
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
};

export type Board = Pick<MonthlyData, "orders" | "columnTotals">;

export type Beside = Omit<BoardMove, "status">;
type Drop = {
  readonly orderId: string;
  readonly above: readonly string[];
};
type StatusWrite = Drop & { readonly status: OrderStatus; readonly beside: Beside | null };
type PlaceWrite = Drop & { readonly beside: Beside };
type DateWrite = { readonly orderId: string; readonly change: OrderDateChange };
type PaidWrite = { readonly orderId: string; readonly paid: boolean };

export function withCardWrite(board: Board, write: OrderWrite): Board {
  const change = shownChange(write);
  const card = board.orders.find(({ orderId }) => orderId === change?.orderId);
  if (!card) return board;
  const edited = withWrite(card, write);
  const columnTotals = { ...board.columnTotals };
  columnTotals[card.status] -= 1;
  columnTotals[edited.status] += 1;
  if (!("above" in write)) {
    const orders = board.orders.map((order) => (order === card ? edited : order));
    return { ...board, orders, columnTotals };
  }
  const above = new Set(write.above);
  const others = board.orders.filter((order) => order !== card);
  const place =
    others.findLastIndex((order) => order.status === edited.status && above.has(order.orderId)) + 1;
  return { ...board, orders: others.toSpliced(place, 0, edited), columnTotals };
}

/** Puts a saved write into every cached copy of its Order: its cards, its row and its page. */
export async function confirmOrderWrite(queryClient: QueryClient, write: OrderWrite) {
  for (const [queryKey] of queryClient.getQueriesData<Board>({ queryKey: ["dashboard"] })) {
    patchCached<Board>(queryClient, queryKey, (board) => withCardWrite(board, write));
  }
  confirmOrder(queryClient, write);
}

const cardWrite = {
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  saved: confirmOrderWrite,
} as const;

export const updateKanbanOrderStatusCommand = defineCommand({
  ...cardWrite,
  persist: ({ orderId, status, beside }: StatusWrite) =>
    beside ? moveOrderOnBoard(orderId, { status, ...beside }) : updateOrderStatus(orderId, status),
  successTitle: ({ status }) => (status === "Owned" ? "Order marked as collected" : undefined),
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update order status. Please try again."),
  }),
});

export const moveKanbanOrderCommand = defineCommand({
  ...cardWrite,
  invalidates: ["dashboard"],
  persist: ({ orderId, beside }: PlaceWrite) => moveOrderOnBoard(orderId, beside),
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to move order. Please try again."),
  }),
});

export const updateKanbanOrderDateCommand = defineCommand({
  ...cardWrite,
  persist: ({ orderId, change }: DateWrite) => updateOrderDate(orderId, change),
  failureToast: (_input, failure) => ({
    title: "Failed to update date",
    description: shownMessageOf(failure, "Failed to update order date"),
  }),
});

export const updateKanbanOrderPaidCommand = defineCommand({
  ...cardWrite,
  persist: ({ orderId, paid }: PaidWrite) => fillOrderPaid(orderId, paid),
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update Paid. Please try again."),
  }),
});
