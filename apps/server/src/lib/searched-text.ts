import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

// What pg_trgm takes for a letter or digit in the database's en_US.utf8 locale. Number forms such as
// "²" and "½" are marks there. So are letters newer than its tables, which this class cannot tell.
const WORD_CHARACTER = String.raw`[\p{L}\p{Nd}]`;
const THREE_IN_A_ROW = new RegExp(`${WORD_CHARACTER}{3}`, "u");
const ONE_OR_TWO = new RegExp(`^${WORD_CHARACTER}{1,2}$`, "u");

/**
 * Whether a trigram index can narrow an ILIKE for this text, with its `%` and `_` escaped or not.
 * Only three letters or digits in a row are sure to give it a trigram of the text itself. For "sa",
 * "a__" or "..." it has none to look up and returns every user's rows.
 */
export const trigramIndexNarrows = (search: string): boolean => THREE_IN_A_ROW.test(search);

/**
 * Whether `%` can only match a text that contains the search. A text without these one or two
 * letters or digits shares at most a quarter of its trigrams with them, below the 0.3 `%` asks for.
 */
export const isLikeOnlyIfContained = (search: string): boolean => ONE_OR_TWO.test(search);

export const withoutTrigramIndex = (column: AnyPgColumn): SQL => sql`(${column} || '')`;

export const containing = (search: string) => `%${search.replaceAll(/[\\%_]/gu, String.raw`\$&`)}%`;

export const searchedText = (column: AnyPgColumn, search: string): AnyPgColumn | SQL =>
  trigramIndexNarrows(search) ? column : withoutTrigramIndex(column);
