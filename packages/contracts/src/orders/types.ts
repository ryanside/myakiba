import type { CollectionItem } from "../collection/types";
import type { OrderedList } from "../shared/ordered-list";
import type { ReleaseDate } from "../shared/release-date";
import type { OrderStatus, ShippingMethod } from "../shared/types";

export type Order = {
  orderId: string;
  title: string;
  shop: string;
  releaseDate: ReleaseDate | null;
  shippingMethod: ShippingMethod;
  orderDate: string | null;
  paymentDate: string | null;
  shippingDate: string | null;
  collectionDate: string | null;
  status: OrderStatus;
  paid: boolean;
  total: number;
  shippingFee: number;
  taxes: number;
  duties: number;
  tariffs: number;
  miscFees: number;
  notes: string;
  itemCount: number;
  readonly images: readonly string[];
  createdAt: string;
  updatedAt: string;
};

/** Every Order the filters match, and their summary. */
export type OrderedOrders = OrderedList<Order> & {
  readonly totalSpent: number;
  readonly activeOrders: number;
  readonly unpaidCosts: number;
};

export type OrderItem = Omit<
  CollectionItem,
  "itemScale" | "createdAt" | "updatedAt" | "orderTitle"
>;
