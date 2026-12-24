import * as z from "zod";
import { releaseDateSchema } from "../shared/release-date";
import { CATEGORIES, SHIPPING_METHODS } from "../shared/constants";
import { paginationLimitSchema, paginationOffsetSchema } from "../shared/pagination";

export const EXPENSE_SCOPES = ["collection", "orders", "shipping"] as const;
const EXPENSE_BREAKDOWN_KEYS = [
  "orderItems",
  "shipping",
  "taxes",
  "duties",
  "tariffs",
  "misc",
] as const;

const stringArraySchema = z
  .union([z.array(z.string()), z.string()])
  .transform((value) => (Array.isArray(value) ? value : [value]));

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

export const expenseFilterOptionsSchema = z.object({
  shopOptions: z.array(z.string()),
});

const spendHeadlineSchema = z.object({
  spend: z.number(),
  undatedSpend: z.object({ orders: z.number(), items: z.number() }),
});

const monthSpendSchema = z.object({
  month: z.string(),
  spend: z.number(),
});

const categoryBreakdownEntrySchema = z.object({
  category: z.enum(CATEGORIES),
  count: z.number(),
  spend: z.number(),
  percentage: z.number(),
});

const costBreakdownEntrySchema = z.object({
  key: z.enum(EXPENSE_BREAKDOWN_KEYS),
  label: z.string(),
  value: z.number(),
  percentage: z.number(),
});

const shippingMethodBreakdownEntrySchema = z.object({
  method: z.enum(SHIPPING_METHODS),
  spend: z.number(),
  percentage: z.number(),
  orderCount: z.number(),
  averageShipping: z.number(),
});

export const expensesCollectionResponseSchema = z.object({
  headline: spendHeadlineSchema,
  summary: z.object({ spend: z.number() }),
  kpis: z.object({
    itemCount: z.number(),
    averageItemCost: z.number(),
    shopCount: z.number(),
  }),
  breakdown: z.array(categoryBreakdownEntrySchema),
  months: z.array(monthSpendSchema),
});

export const expensesOrdersResponseSchema = z.object({
  headline: spendHeadlineSchema,
  summary: z.object({ spend: z.number() }),
  kpis: z.object({
    paidOrderCount: z.number(),
    orderItemCount: z.number(),
    unpaidOrderCount: z.number(),
    unpaidCosts: z.number(),
  }),
  breakdown: z.array(costBreakdownEntrySchema),
  months: z.array(monthSpendSchema),
});

export const expensesShippingResponseSchema = z.object({
  headline: spendHeadlineSchema,
  summary: z.object({ spend: z.number() }),
  kpis: z.object({
    chargedOrderCount: z.number(),
    freeOrderCount: z.number(),
    averageShipping: z.number(),
  }),
  breakdown: z.array(shippingMethodBreakdownEntrySchema),
  months: z.array(monthSpendSchema),
});

const baseShopRowSchema = z.object({
  id: z.string(),
  shop: z.string(),
  spend: z.number(),
  share: z.number(),
});

const collectionShopRowSchema = baseShopRowSchema.extend({
  scope: z.literal("collection"),
  itemCount: z.number(),
  averageItemCost: z.number(),
});

const ordersShopRowSchema = baseShopRowSchema.extend({
  scope: z.literal("orders"),
  orderCount: z.number(),
  averageOrder: z.number(),
  orderItemCount: z.number(),
  fees: z.number(),
});

const shippingShopRowSchema = baseShopRowSchema.extend({
  scope: z.literal("shipping"),
  orderCount: z.number(),
  averageShipping: z.number(),
});

export const expenseShopRowSchema = z.discriminatedUnion("scope", [
  collectionShopRowSchema,
  ordersShopRowSchema,
  shippingShopRowSchema,
]);

export const expenseShopsResponseSchema = z.object({
  items: z.array(expenseShopRowSchema),
  totalCount: z.number(),
});

const expenseOrderSchema = z.object({
  orderId: z.string(),
  title: z.string(),
  shop: z.string(),
  expenseDate: releaseDateSchema.nullable(),
  images: z.array(z.string()),
  feeSpend: z.number(),
  totalSpend: z.number(),
});

const shopFeeBreakdownSchema = z.object({
  shipping: z.number(),
  taxes: z.number(),
  duties: z.number(),
  tariffs: z.number(),
  miscFees: z.number(),
});

const shopExpansionItemSchema = z.object({
  collectionId: z.string(),
  itemId: z.string(),
  externalId: z.number().nullable(),
  title: z.string(),
  image: z.string().nullable(),
});

const collectionShopExpansionSchema = z.object({
  scope: z.literal("collection"),
  items: z.array(shopExpansionItemSchema),
});

const ordersShopExpansionSchema = z.object({
  scope: z.literal("orders"),
  feeBreakdown: shopFeeBreakdownSchema,
  topOrders: z.array(expenseOrderSchema),
});

const shippingShopExpansionSchema = z.object({
  scope: z.literal("shipping"),
  methods: z.array(
    shippingMethodBreakdownEntrySchema.omit({ percentage: true, averageShipping: true }),
  ),
  topOrders: z.array(expenseOrderSchema),
});

export const shopExpansionResponseSchema = z.discriminatedUnion("scope", [
  collectionShopExpansionSchema,
  ordersShopExpansionSchema,
  shippingShopExpansionSchema,
]);

export type ExpenseScope = (typeof EXPENSE_SCOPES)[number];
export type ExpenseFilters = z.infer<typeof expenseFiltersSchema>;
export type ExpenseShopFilters = z.infer<typeof expenseShopFiltersSchema>;
export type ExpenseFilterOptions = z.infer<typeof expenseFilterOptionsSchema>;
export type ExpenseShopRow = z.infer<typeof expenseShopRowSchema>;
export type ExpenseShopsResponse = z.infer<typeof expenseShopsResponseSchema>;
export type ExpenseOrder = z.infer<typeof expenseOrderSchema>;
export type ExpensesCollectionResponse = z.infer<typeof expensesCollectionResponseSchema>;
export type ExpensesOrdersResponse = z.infer<typeof expensesOrdersResponseSchema>;
export type ExpensesShippingResponse = z.infer<typeof expensesShippingResponseSchema>;
export type ShopExpansionResponse = z.infer<typeof shopExpansionResponseSchema>;
