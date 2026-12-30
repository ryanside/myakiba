import * as z from "zod";
import { paginationLimitSchema, paginationOffsetSchema } from "../shared/pagination";
import { SEARCH_MAX_LENGTH } from "../shared/constants";
import { stringArraySchema } from "../search/query-params";
import type { ReleaseDate } from "../shared/release-date";
import type { ShippingMethod } from "../shared/types";

export const EXPENSE_SCOPES = ["collection", "orders", "shipping"] as const;

export const expenseFiltersSchema = z.object({
  dateStart: z.iso.date().optional(),
  dateEnd: z.iso.date().optional(),
  shop: stringArraySchema.optional(),
});

export const expenseShopFiltersSchema = expenseFiltersSchema.extend({
  scope: z.enum(EXPENSE_SCOPES),
  search: z.string().max(SEARCH_MAX_LENGTH).optional(),
  limit: paginationLimitSchema.optional(),
  offset: paginationOffsetSchema.optional(),
});

export type ExpenseScope = (typeof EXPENSE_SCOPES)[number];
export type ExpenseFilters = z.infer<typeof expenseFiltersSchema>;
export type ExpenseShopFilters = z.infer<typeof expenseShopFiltersSchema>;

type ShopSpend = { id: string; shop: string; spend: number; share: number };
export type ExpenseShopRow =
  | (ShopSpend & { scope: "collection"; itemCount: number; averageItemCost: number })
  | (ShopSpend & {
      scope: "orders";
      orderCount: number;
      averageOrder: number;
      orderItemCount: number;
      fees: number;
    })
  | (ShopSpend & { scope: "shipping"; orderCount: number; averageShipping: number });
export type ExpenseShopsResponse = { items: ExpenseShopRow[]; totalCount: number };

export type ShopExpansionItem = {
  collectionId: string;
  itemId: string;
  externalId: number | null;
  title: string;
  image: string | null;
};
export type ExpenseOrder = {
  orderId: string;
  title: string;
  shop: string;
  expenseDate: ReleaseDate | null;
  images: string[];
  feeSpend: number;
  totalSpend: number;
};
type ShopFees = {
  shipping: number;
  taxes: number;
  duties: number;
  tariffs: number;
  miscFees: number;
};
export type ShopExpansionResponse =
  | { scope: "collection"; items: ShopExpansionItem[] }
  | { scope: "orders"; feeBreakdown: ShopFees; topOrders: ExpenseOrder[] }
  | {
      scope: "shipping";
      methods: { method: ShippingMethod; spend: number; orderCount: number }[];
      topOrders: ExpenseOrder[];
    };
