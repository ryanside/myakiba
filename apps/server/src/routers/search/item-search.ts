import { and, eq, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { alias, unionAll } from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { entry, entry_to_item, item } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import { holdsTrigram, isLikeOnlyIfContained, searchedText } from "@/lib/searched-text";

const found = alias(item, "found");

const containing = (text: string) => `%${text.replaceAll(/[\\%_]/gu, String.raw`\$&`)}%`;

type ItemSearch = {
  readonly where: SQL | undefined;
  readonly byTitleOrMfcId: SQL | undefined;
  readonly orderBy: readonly (readonly [AnyPgColumn | SQL, "asc" | "desc"])[];
};

export function itemSearch(tx: ReadTx, userId: string, search: string | undefined): ItemSearch {
  const listed = and(eq(item.ownerId, userId), eq(item.source, "mfc"), isNotNull(item.externalId));
  const newestFirst = [
    [item.createdAt, "desc"],
    [item.id, "desc"],
  ] as const;
  if (!search) return { where: listed, byTitleOrMfcId: listed, orderBy: newestFirst };

  const isDigits = /^\d+$/.test(search);
  const titleContains = (title: AnyPgColumn) =>
    ilike(searchedText(title, search), containing(search));
  const hasExternalId = (externalId: AnyPgColumn) =>
    isDigits ? sql`${externalId}::text = ${String(Number(search))}` : sql`FALSE`;
  const hasExternalIdPrefix = (externalId: AnyPgColumn) =>
    isDigits ? sql`${externalId}::text LIKE ${`${search}%`}` : sql`FALSE`;
  const nameContains = ilike(searchedText(entry.name, search), containing(search));

  // The subquery hides the text from the planner. When it sees the text it expects a few matches, so
  // it reads the trigram index alone and rechecks every user's titles.
  const isLike = (text: AnyPgColumn) =>
    isLikeOnlyIfContained(search) ? sql`FALSE` : sql`${text} % (SELECT ${search}::text)`;

  const itemsWhere = (match: SQL | undefined) =>
    tx
      .select({ id: found.id })
      .from(found)
      .where(and(eq(found.ownerId, userId), match));
  const itemsOfEntriesWhere = (match: SQL | undefined) =>
    tx
      .select({ id: entry_to_item.itemId })
      .from(entry_to_item)
      .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
      .where(and(eq(entry.ownerId, userId), eq(entry.source, "mfc"), match));

  const hasFoundId = or(hasExternalId(found.externalId), hasExternalIdPrefix(found.externalId));
  // With an index each match has its own branch, so that each can use one. Without, one read of the
  // viewer's rows tests them all.
  const matches = holdsTrigram(search)
    ? unionAll(
        itemsWhere(titleContains(found.title)),
        itemsWhere(isLike(found.title)),
        itemsWhere(hasFoundId),
        itemsOfEntriesWhere(nameContains),
        itemsOfEntriesWhere(isLike(entry.name)),
      )
    : unionAll(
        itemsWhere(or(titleContains(found.title), isLike(found.title), hasFoundId)),
        itemsOfEntriesWhere(or(nameContains, isLike(entry.name))),
      );
  const relevance = sql<number>`CASE
      WHEN ${hasExternalId(item.externalId)} THEN 0
      WHEN ${hasExternalIdPrefix(item.externalId)} THEN 1
      WHEN LOWER(${item.title}) = LOWER(${search}) THEN 2
      WHEN ${titleContains(item.title)} THEN 3
      WHEN ${isLike(item.title)} THEN 4
      WHEN ${inArray(item.id, itemsOfEntriesWhere(nameContains))} THEN 5
      ELSE 6
    END`;
  const titleSimilarity = sql<number>`CASE
      WHEN POSITION(' ' || LOWER(${search}) || ' ' IN ' ' || LOWER(${item.title}) || ' ') > 0 THEN 1
      ELSE GREATEST(SIMILARITY(${item.title}, ${search}), WORD_SIMILARITY(${search}, ${item.title}))
    END`;
  const isShort = [...search].length <= 2;

  return {
    where: and(listed, inArray(item.id, matches)),
    byTitleOrMfcId: and(
      listed,
      or(
        titleContains(item.title),
        hasExternalId(item.externalId),
        hasExternalIdPrefix(item.externalId),
      ),
    ),
    orderBy: [
      [relevance, "asc"],
      ...(isShort ? [] : [[titleSimilarity, "desc"] as const]),
      ...newestFirst,
    ],
  };
}
