import type { CollectionItem } from "../collection/types";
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

/** The id of every Order the filters match in order, the first of their rows, and their summary. */
export type OrderedOrders = {
  readonly ids: readonly string[];
  readonly head: readonly Order[];
  readonly totalCount: number;
  readonly totalSpent: number;
  readonly activeOrders: number;
  readonly unpaidCosts: number;
};

export type OrderItem = Omit<
  CollectionItem,
  "itemScale" | "createdAt" | "updatedAt" | "orderTitle"
>;
