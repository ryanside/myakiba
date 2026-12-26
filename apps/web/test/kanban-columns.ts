import type { DashboardKanbanOrder } from "@/queries/dashboard";

export const countByStatus = (orders: readonly Pick<DashboardKanbanOrder, "status">[]) => ({
  Ordered: orders.filter(({ status }) => status === "Ordered").length,
  Shipped: orders.filter(({ status }) => status === "Shipped").length,
  Owned: orders.filter(({ status }) => status === "Owned").length,
});

export function uncutColumns(orders: readonly Pick<DashboardKanbanOrder, "status">[]) {
  return {
    columnTotals: countByStatus(orders),
    ordersPages: { Ordered: {}, Shipped: {}, Owned: {} },
  };
}

export const order = (
  orderId: string,
  status: DashboardKanbanOrder["status"],
  fields: Partial<DashboardKanbanOrder> = {},
): DashboardKanbanOrder => ({
  orderId,
  title: `${orderId} preorder`,
  status,
  shop: "AmiAmi",
  total: 1000,
  shippingFee: 0,
  taxes: 0,
  duties: 0,
  tariffs: 0,
  miscFees: 0,
  itemImages: [],
  releaseDate: null,
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  paid: false,
  ...fields,
});
