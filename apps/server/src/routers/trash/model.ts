import * as z from "zod";
import { LIST_PAGE_SIZE } from "@myakiba/contracts/lists/schema";
import {
  paginationLimitSchema,
  paginationOffsetSchema,
} from "@myakiba/contracts/shared/pagination";

export const trashPageQuerySchema = z.object({
  limit: paginationLimitSchema.default(LIST_PAGE_SIZE),
  offset: paginationOffsetSchema.default(0),
});
