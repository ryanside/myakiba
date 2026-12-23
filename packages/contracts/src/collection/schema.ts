import * as z from "zod";
import { MAX_ADD_ROWS } from "../add/constants";
import { itemIdField } from "../add/schema";
import { CATEGORIES, CONDITIONS, SHIPPING_METHODS } from "../shared/constants";
import {
  paginationLimitSchema,
  paginationOffsetSchema,
  sortDirectionSchema,
} from "../shared/pagination";
import { collectionSearchSortSchema } from "../search/schema";

export const collectionSearchSchema = z.object({
  limit: paginationLimitSchema.optional(),
  offset: paginationOffsetSchema.optional(),
  sort: collectionSearchSortSchema.optional(),
  order: sortDirectionSchema.optional(),
  search: z.string().optional(),
  paidMin: z.coerce.number().int().optional(),
  paidMax: z.coerce.number().int().optional(),
  shop: z.array(z.string()).optional(),
  payDateStart: z.iso.date().optional(),
  payDateEnd: z.iso.date().optional(),
  shipDateStart: z.iso.date().optional(),
  shipDateEnd: z.iso.date().optional(),
  colDateStart: z.iso.date().optional(),
  colDateEnd: z.iso.date().optional(),
  shipMethod: z.array(z.enum(SHIPPING_METHODS)).optional(),
  relDateStart: z.iso.date().optional(),
  relDateEnd: z.iso.date().optional(),
  relPriceMin: z.coerce.number().int().optional(),
  relPriceMax: z.coerce.number().int().optional(),
  relCurrency: z.array(z.string()).optional(),
  category: z.array(z.enum(CATEGORIES)).optional(),
  entries: z.array(z.string()).optional(),
  scale: z.array(z.string()).optional(),
  tags: z.array(z.string()).optional(),
  condition: z.array(z.enum(CONDITIONS)).optional(),
  /** Collection Items outside an Order with no Realized Expense Date. */
  undated: z.boolean().optional(),
  ids: z.array(itemIdField).max(MAX_ADD_ROWS).optional(),
});

export type CollectionFilters = z.infer<typeof collectionSearchSchema>;
