import * as z from "zod";
import { CATEGORIES, CONDITIONS, SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import { collectionSearchSortSchema } from "@myakiba/contracts/search/schema";
import { MAX_ADD_ROWS } from "@myakiba/contracts/add/constants";
import { itemIdField } from "@myakiba/contracts/add/schema";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { sortDirectionSchema } from "@myakiba/contracts/shared/pagination";
import { idListSchema, WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import {
  commaSeparatedStringArraySchema,
  createCommaSeparatedEnumArraySchema,
  stringArraySchema,
} from "@myakiba/contracts/search/query-params";

const commaSeparatedShipMethodArray = createCommaSeparatedEnumArraySchema(SHIPPING_METHODS);
const commaSeparatedConditionArray = createCommaSeparatedEnumArraySchema(CONDITIONS);
const commaSeparatedCategoryArray = createCommaSeparatedEnumArraySchema(CATEGORIES);

export const collectionQuerySchema = collectionSearchSchema.extend({
  sort: collectionSearchSortSchema.default("manual"),
  order: sortDirectionSchema.default("desc"),
  shop: stringArraySchema.optional(),
  shipMethod: commaSeparatedShipMethodArray,
  relCurrency: commaSeparatedStringArraySchema,
  category: commaSeparatedCategoryArray,
  entries: commaSeparatedStringArraySchema,
  scale: commaSeparatedStringArraySchema,
  tags: stringArraySchema.optional(),
  condition: commaSeparatedConditionArray,
  undated: z.stringbool().optional(),
  ids: commaSeparatedStringArraySchema.pipe(z.array(itemIdField).max(MAX_ADD_ROWS).optional()),
});

export type CollectionQuery = z.infer<typeof collectionQuerySchema>;

export const collectionParamSchema = z.object({
  id: z.string().max(WRITE_LIMITS.id),
});

export const collectionDeleteSchema = z.object({
  ids: idListSchema,
});
