import * as z from "zod";
import { CATEGORIES, DEFAULT_PAGE_SIZE, ORDER_STATUSES } from "../shared/constants";
import {
  paginationLimitSchema,
  paginationOffsetSchema,
  paginationPageSchema,
} from "../shared/pagination";
import { releaseDateSchema } from "../shared/release-date";
import { commaSeparatedStringArraySchema } from "./query-params";

export const orderSearchSortSchema = z.enum([
  "manual",
  "title",
  "shop",
  "orderDate",
  "paymentDate",
  "shippingDate",
  "collectionDate",
  "releaseDate",
  "shippingMethod",
  "total",
  "shippingFee",
  "taxes",
  "duties",
  "tariffs",
  "miscFees",
  "itemCount",
  "status",
  "paid",
  "createdAt",
]);

export const collectionSearchSortSchema = z.enum([
  "manual",
  "itemTitle",
  "itemCategory",
  "itemScale",
  "status",
  "count",
  "score",
  "price",
  "shop",
  "orderDate",
  "paymentDate",
  "shippingDate",
  "releaseDate",
  "collectionDate",
  "createdAt",
]);

export const searchCommandQuerySchema = z.object({
  search: z.string().trim().min(1),
});

export const ITEM_SEARCH_MAX_LENGTH = 200;

export const itemDatabaseSearchSchema = z.object({
  query: z
    .string()
    .trim()
    .max(ITEM_SEARCH_MAX_LENGTH)
    .optional()
    .transform((value) => value || undefined),
  page: paginationPageSchema.default(1),
  pageSize: paginationLimitSchema.default(DEFAULT_PAGE_SIZE),
});

export const itemDatabaseReleaseSummarySchema = z.object({
  date: releaseDateSchema,
  price: z.number().int().nullable(),
  priceCurrency: z.string().nullable(),
});

export const itemDatabaseItemSchema = z.object({
  itemId: z.string(),
  externalId: z.number().int().positive(),
  title: z.string(),
  image: z.string().nullable(),
  category: z.enum(CATEGORIES).nullable(),
  latestRelease: itemDatabaseReleaseSummarySchema.nullable(),
  collectionCount: z.number().int().nonnegative(),
  onOrderCount: z.number().int().nonnegative(),
  wishlisted: z.boolean(),
});

export const itemDatabaseSearchResponseSchema = z.object({
  items: z.array(itemDatabaseItemSchema),
  totalCount: z.number().int().nonnegative(),
});

const searchCommandItemResultSchema = itemDatabaseItemSchema.omit({ latestRelease: true });

const searchCommandCharacterResultSchema = z.object({
  entryId: z.string(),
  name: z.string(),
  /** The character's Owned Collection Items, the ones the Collection page lists. */
  ownedCount: z.number().int().nonnegative(),
});

const searchCommandOrderResultSchema = z.object({
  orderId: z.string(),
  orderTitle: z.string(),
  itemImages: z.array(z.string()),
  shop: z.string(),
  status: z.enum(ORDER_STATUSES),
  paid: z.boolean(),
});

const searchCommandListResultSchema = z.object({
  listId: z.string(),
  listTitle: z.string(),
});

export const searchCommandDataSchema = z.object({
  itemResults: z.array(searchCommandItemResultSchema),
  characterResults: z.array(searchCommandCharacterResultSchema),
  orderResults: z.array(searchCommandOrderResultSchema),
  listResults: z.array(searchCommandListResultSchema),
});

export const searchEntriesQuerySchema = z.object({
  search: z.string().trim().min(1),
  limit: paginationLimitSchema.optional(),
  offset: paginationOffsetSchema.optional(),
});

export const entryNamesQuerySchema = z.object({
  ids: commaSeparatedStringArraySchema.pipe(z.array(z.string()).min(1)),
});

export const searchEntryResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string().nullable(),
});

export const searchEntriesResponseSchema = z.object({
  entries: z.array(searchEntryResultSchema),
});

const suggestedEntrySchema = searchEntryResultSchema.extend({
  uses: z.number().int().positive(),
});

export const suggestedEntriesResponseSchema = z.object({
  entries: z.array(suggestedEntrySchema),
});

export const searchOrdersQuerySchema = z.object({
  title: z.string().optional(),
  limit: paginationLimitSchema.optional(),
  offset: paginationOffsetSchema.optional(),
});

export const searchOrderIdAndTitleSchema = z.object({
  id: z.string(),
  title: z.string(),
  images: z.array(z.string()),
});

export const searchOrdersResponseSchema = z.object({
  orderIdsAndTitles: z.array(searchOrderIdAndTitleSchema),
});

export type OrderSearchSort = z.infer<typeof orderSearchSortSchema>;
export type CollectionSearchSort = z.infer<typeof collectionSearchSortSchema>;
export type SearchCommandData = z.infer<typeof searchCommandDataSchema>;
export type ItemDatabaseSearch = z.infer<typeof itemDatabaseSearchSchema>;
export type ItemDatabaseItem = z.infer<typeof itemDatabaseItemSchema>;
export type ItemDatabaseSearchResponse = z.infer<typeof itemDatabaseSearchResponseSchema>;
export type SearchEntriesQuery = z.infer<typeof searchEntriesQuerySchema>;
export type SearchEntryResult = z.infer<typeof searchEntryResultSchema>;
export type SearchEntriesResponse = z.infer<typeof searchEntriesResponseSchema>;
export type SuggestedEntriesResponse = z.infer<typeof suggestedEntriesResponseSchema>;
export type SearchOrdersQuery = z.infer<typeof searchOrdersQuerySchema>;
export type SearchOrderIdAndTitle = z.infer<typeof searchOrderIdAndTitleSchema>;
export type SearchOrdersResponse = z.infer<typeof searchOrdersResponseSchema>;
