import * as z from "zod";
import { paginationLimitSchema, paginationOffsetSchema } from "../shared/pagination";
import { stringArraySchema } from "../search/query-params";

export const EXPENSE_SCOPES = ["collection", "orders", "shipping"] as const;

export const expenseFiltersSchema = z.object({
  dateStart: z.iso.date().optional(),
  dateEnd: z.iso.date().optional(),
  shop: stringArraySchema.optional(),
});

export const expenseShopFiltersSchema = expenseFiltersSchema.extend({
  scope: z.enum(EXPENSE_SCOPES),
  search: z.string().optional(),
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
