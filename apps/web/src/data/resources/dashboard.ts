import type { QueryClient } from "@tanstack/react-query";
import type { BoardMove } from "@myakiba/contracts/orders/schema";
import type { BoardSort } from "@myakiba/contracts/shared/board-sort";
import type { OrderStatus } from "@myakiba/contracts/shared/types";
import { shownMessageOf } from "../api";
import { getDashboard, getMonthlyDashboard } from "@/queries/dashboard";
import type { DashboardKanbanOrder, MonthlyData } from "@/queries/dashboard";
import {
  fillOrderPaid,
  moveOrderOnBoard,
  moveOrders,
  updateOrderDate,
  updateOrderStatus,
} from "@/queries/orders";
import type { OrderDateChange } from "@/queries/orders";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, rootedRead } from "../client";
import { patchCached } from "../row-edit";
import { ORDER_EDITS } from "./orders";

type BoardInput = { readonly sort: BoardSort };
type Month = { readonly month: number; readonly year: number };

export const dashboard = {
  overview: rootedRead("dashboard", {
    key: ({ sort }: BoardInput) => ["dashboard", "overview", sort] as const,
    load: ({ sort }) => getDashboard(sort),
    keepPrevious: () => true,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  monthly: rootedRead("dashboard", {
    key: ({ month, year, sort }: Month & BoardInput) =>
      ["dashboard", "monthly", month, year, sort] as const,
    load: ({ month, year, sort }) => getMonthlyDashboard(month, year, sort),
    keepPrevious: (_previousData, { month, year }, previousKey) =>
      previousKey[2] === month && previousKey[3] === year,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
};

export type Board = Pick<MonthlyData, "orders" | "columnTotals" | "sort">;

export type Beside = Omit<BoardMove, "status">;
type Drop = {
  readonly orderId: string;
  readonly above: readonly string[];
};
type StatusWrite = Drop & { readonly status: OrderStatus; readonly beside: Beside | null };
type PlaceWrite = Drop & { readonly beside: Beside };
type DateWrite = { readonly orderId: string; readonly change: OrderDateChange };
type PaidWrite = { readonly orderId: string; readonly paid: boolean };

export type CardWrite = StatusWrite | PlaceWrite | DateWrite | PaidWrite;

function editCard(card: DashboardKanbanOrder, write: DateWrite | PaidWrite): DashboardKanbanOrder {
  if ("paid" in write) return { ...card, paid: write.paid };
  const { field, date } = write.change;
  return { ...card, [field]: date };
}

export function withCardWrite(board: Board, write: CardWrite): Board {
  const card = board.orders.find(({ orderId }) => orderId === write.orderId);
  if (!card) return board;
  if (!("above" in write)) {
    const edited = editCard(card, write);
    return { ...board, orders: board.orders.map((order) => (order === card ? edited : order)) };
  }
  if (!("status" in write) && board.sort === "date") return board;
  const status = "status" in write ? write.status : card.status;
  const above = new Set(write.above);
  const others = board.orders.filter((order) => order !== card);
  const place =
    others.findLastIndex((order) => order.status === status && above.has(order.orderId)) + 1;
  const columnTotals = { ...board.columnTotals };
  columnTotals[card.status] -= 1;
  columnTotals[status] += 1;
  return { ...board, orders: others.toSpliced(place, 0, { ...card, status }), columnTotals };
}

async function confirmCard(queryClient: QueryClient, write: CardWrite): Promise<void> {
  for (const [queryKey] of queryClient.getQueriesData<Board>({ queryKey: ["dashboard"] })) {
    patchCached<Board>(queryClient, queryKey, (board) => ({
      ...board,
      ...withCardWrite(board, write),
    }));
  }
}

const cardWrite = {
  queue: ORDER_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  saved: confirmCard,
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
  invalidates: ["orders", "dashboard"],
  persist: ({ orderId, beside }: PlaceWrite) => moveOrders({ movedIds: [orderId], ...beside }),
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
