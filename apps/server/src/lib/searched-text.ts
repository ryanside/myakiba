import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

/**
 * Whether a trigram index can narrow a search for this text. It holds runs of three characters,
 * and none of marks alone, so it answers "sa", "初音" or "..." with every user's rows.
 */
export const holdsTrigram = (search: string): boolean =>
  [...search].length > 2 && /[\p{L}\p{N}]/u.test(search);

/** The column as an expression its trigram index does not cover, so Postgres never reads that index. */
export const withoutTrigramIndex = (column: AnyPgColumn): SQL => sql`(${column} || '')`;

/** The column to match `search` against, so that a short search reads the viewer's own rows alone. */
export const searchedText = (column: AnyPgColumn, search: string): AnyPgColumn | SQL =>
  holdsTrigram(search) ? column : withoutTrigramIndex(column);
