import { positionOrderInputSchema } from "../shared/position-order";
import * as z from "zod";
import { ORDER_STATUSES, SHIPPING_METHODS } from "../shared/constants";
import {
  paginationLimitSchema,
  paginationOffsetSchema,
  sortDirectionSchema,
} from "../shared/pagination";
import { ORDER_CASCADE_OPTIONS } from "./constants";
import { orderSearchSortSchema } from "../search/schema";
import { WRITE_LIMITS } from "../shared/write-limits";
import { releaseDateSchema } from "../shared/release-date";

export const orderFiltersSchema = z.object({
  sort: orderSearchSortSchema.optional(),
  order: sortDirectionSchema.optional(),
  search: z.string().optional(),
  shop: z.array(z.string()).optional(),
  releaseDateStart: z.iso.date().optional(),
  releaseDateEnd: z.iso.date().optional(),
  shipMethod: z.array(z.enum(SHIPPING_METHODS)).optional(),
  orderDateStart: z.iso.date().optional(),
  orderDateEnd: z.iso.date().optional(),
  payDateStart: z.iso.date().optional(),
  payDateEnd: z.iso.date().optional(),
  expenseDateStart: z.iso.date().optional(),
  expenseDateEnd: z.iso.date().optional(),
  shipDateStart: z.iso.date().optional(),
  shipDateEnd: z.iso.date().optional(),
  colDateStart: z.iso.date().optional(),
  colDateEnd: z.iso.date().optional(),
  status: z.array(z.enum(ORDER_STATUSES)).optional(),
  paid: z.boolean().optional(),
  overdue: z.boolean().optional(),
  /** Orders with no Realized Expense Date. */
  undated: z.boolean().optional(),
  totalMin: z.coerce.number().int().optional(),
  totalMax: z.coerce.number().int().optional(),
  paidItemsMin: z.coerce.number().int().optional(),
  shippingFeeMin: z.coerce.number().int().optional(),
  shippingFeeMax: z.coerce.number().int().optional(),
});

export const searchSchema = orderFiltersSchema;

export const RELEASE_MONTHS = ["this", "next"] as const;

export const ordersPageSearchSchema = orderFiltersSchema.extend({
  releaseMonth: z.enum(RELEASE_MONTHS).optional(),
});

export const orderItemsQuerySchema = z.object({
  limit: paginationLimitSchema.default(6),
  offset: paginationOffsetSchema.default(0),
  sort: z
    .enum(["manual", "title", "orderDate", "releaseDate", "count", "price", "status", "createdAt"])
    .default("manual"),
  order: sortDirectionSchema.default("desc"),
});

export const orderItemIdsQuerySchema = orderItemsQuerySchema.omit({ limit: true, offset: true });

export const newOrderSchema = z.strictObject({
  status: z.enum(ORDER_STATUSES),
  paid: z.boolean(),
  title: z.string().max(WRITE_LIMITS.title),
  shop: z.string().trim().max(WRITE_LIMITS.shop),
  orderDate: z.iso.date().nullable(),
  releaseDate: releaseDateSchema.nullable(),
  paymentDate: z.iso.date().nullable(),
  shippingDate: z.iso.date().nullable(),
  collectionDate: z.iso.date().nullable(),
  shippingMethod: z.enum(SHIPPING_METHODS),
  shippingFee: z.number().int(),
  taxes: z.number().int(),
  duties: z.number().int(),
  tariffs: z.number().int(),
  miscFees: z.number().int(),
  notes: z.string().max(WRITE_LIMITS.notes),
});

export const orderEditSchema = newOrderSchema.partial();

export const editedOrderSchema = newOrderSchema.extend({
  orderId: z.string().max(WRITE_LIMITS.id),
});

export const cascadeOptionSchema = z.enum(ORDER_CASCADE_OPTIONS);
/** A drop on the Dashboard board: the card it lands beside, and the status when its column changes. */
export const boardMoveSchema = positionOrderInputSchema.omit({ movedIds: true }).extend({
  status: z.enum(ORDER_STATUSES).optional(),
  anchorId: z.string().trim().min(1).max(WRITE_LIMITS.id),
});
export type BoardMove = z.infer<typeof boardMoveSchema>;

export const cascadeOptionsSchema = z.array(cascadeOptionSchema).max(ORDER_CASCADE_OPTIONS.length);

export type OrderFilters = z.infer<typeof orderFiltersSchema>;
export type ReleaseMonth = (typeof RELEASE_MONTHS)[number];
export type OrdersPageSearch = z.infer<typeof ordersPageSearchSchema>;
export type OrderItemsQuery = z.infer<typeof orderItemsQuerySchema>;
export type OrderItemIdsQuery = z.infer<typeof orderItemIdsQuerySchema>;
export type NewOrder = z.infer<typeof newOrderSchema>;
export type OrderEdit = z.infer<typeof orderEditSchema>;
export type EditedOrder = z.infer<typeof editedOrderSchema>;
export type OrderDraft = Omit<NewOrder, "title">;
export type CascadeOption = z.infer<typeof cascadeOptionSchema>;
export type CascadeOptions = z.infer<typeof cascadeOptionsSchema>;
