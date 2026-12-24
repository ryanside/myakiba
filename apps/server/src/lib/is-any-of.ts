import { sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * `inArray` for a list as long as the user's data. It binds one parameter, where `inArray` binds one
 * per id and Postgres refuses more than 65,535.
 */
export const isAnyOf = (column: AnyPgColumn, ids: readonly string[]) =>
  sql`${column} = ANY(ARRAY(SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::text::jsonb)))`;
