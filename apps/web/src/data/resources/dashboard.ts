import type { QueryClient } from "@tanstack/react-query";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { shownMessageOf } from "../api";
import { getDashboard, getMonthlyDashboard } from "@/queries/dashboard";
import type { DashboardKanbanOrder, MonthlyData } from "@/queries/dashboard";
import { updateOrderDate, fillOrderPaid, updateOrderStatus } from "@/queries/orders";
import type { OrderDateChange } from "@/queries/orders";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, rootedRead } from "../client";
import { patchCached } from "../row-edit";
import { ORDER_EDITS } from "./orders";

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

type StatusWrite = {
  readonly orderId: string;
  readonly status: OrderStatus;
  /** The Orders above the card in its new column, from the top. The card goes right below the last one still there. */
  readonly above: readonly string[];
};
type DateWrite = { readonly orderId: string; readonly change: OrderDateChange };
type PaidWrite = { readonly orderId: string; readonly paid: boolean };

/** What one write from the board changes on it. An Order Fill or an Order page's edit has no such shape. */
export type CardWrite = StatusWrite | DateWrite | PaidWrite;

function editCard(card: DashboardKanbanOrder, write: DateWrite | PaidWrite): DashboardKanbanOrder {
  if ("paid" in write) return { ...card, paid: write.paid };
  const { field, date } = write.change;
  return { ...card, [field]: date };
}

/** The board once a write has saved. A write already on it, or to an Order it does not show, changes nothing. */
export function withCardWrite(board: Board, write: CardWrite): Board {
  const card = board.orders.find(({ orderId }) => orderId === write.orderId);
  if (!card) return board;
  if (!("status" in write)) {
    const edited = editCard(card, write);
    return { ...board, orders: board.orders.map((order) => (order === card ? edited : order)) };
  }
  const { status } = write;
  const above = new Set(write.above);
  const others = board.orders.filter((order) => order !== card);
  const place =
    others.findLastIndex((order) => order.status === status && above.has(order.orderId)) + 1;
  const columnTotals = { ...board.columnTotals };
  columnTotals[card.status] -= 1;
  columnTotals[status] += 1;
  return { orders: others.toSpliced(place, 0, { ...card, status }), columnTotals };
}

/** Puts a saved write on every cached board, so the card stays put until the refetch lands. */
async function confirmCard(queryClient: QueryClient, write: CardWrite): Promise<void> {
  for (const [queryKey] of queryClient.getQueriesData<Board>({ queryKey: ["dashboard"] })) {
    patchCached<Board>(queryClient, queryKey, (board) => ({
      ...board,
      ...withCardWrite(board, write),
    }));
  }
}

/** A card's changes wait in the app's one queue of Order edits, and the board lays them over what it read. */
const cardWrite = {
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  saved: confirmCard,
} as const;

export const updateKanbanOrderStatusCommand = defineCommand({
  ...cardWrite,
  persist: ({ orderId, status }: StatusWrite) => updateOrderStatus(orderId, status),
  successTitle: ({ status }) => (status === "Owned" ? "Order marked as collected" : undefined),
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update order status. Please try again."),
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
