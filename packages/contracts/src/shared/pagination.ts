import * as z from "zod";
import { MAX_LIMIT } from "./constants";

export const paginationLimitSchema = z.coerce.number<number>().int().positive().max(MAX_LIMIT);
export const paginationOffsetSchema = z.coerce.number<number>().int().nonnegative();
export const paginationPageSchema = z.coerce.number().int().positive();
export const sortDirectionSchema = z.enum(["asc", "desc"]);

/** The page and sort of a parsed list query. */
export type PageRequest<TSort extends string> = {
  readonly limit: number;
  readonly offset: number;
  readonly sort: TSort;
  readonly order: z.infer<typeof sortDirectionSchema>;
};

/** A server-paginated list response. `totalCount` counts the whole filtered set, not the page. */
export type Page<T> = {
  readonly items: readonly T[];
  readonly totalCount: number;
};
