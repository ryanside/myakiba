import type { DashboardKanbanOrder } from "@/queries/dashboard";

export const countByStatus = (orders: readonly Pick<DashboardKanbanOrder, "status">[]) => ({
  Ordered: orders.filter(({ status }) => status === "Ordered").length,
  Shipped: orders.filter(({ status }) => status === "Shipped").length,
  Owned: orders.filter(({ status }) => status === "Owned").length,
});

/** The board's props for columns that show every Order they hold. */
export function uncutColumns(orders: readonly Pick<DashboardKanbanOrder, "status">[]) {
  return {
    sort: "date" as const,
    columnTotals: countByStatus(orders),
    ordersPages: { Ordered: {}, Shipped: {}, Owned: {} },
  };
}
