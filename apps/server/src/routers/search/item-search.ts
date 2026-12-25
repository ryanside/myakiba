import { and, eq, getTableColumns, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { unionAll } from "drizzle-orm/pg-core";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { entry, entry_to_item, item } from "@myakiba/db/schema/figure";
import type { ReadTx } from "@myakiba/db/tx";
import { holdsTrigram, searchedText } from "@/lib/searched-text";

const containing = (text: string) => `%${text.replaceAll(/[\\%_]/gu, String.raw`\$&`)}%`;

/**
 * The viewer's Items that match `search`, best match first, as a subquery named `item`, so a select
 * reads its columns through the `item` table. `reach` is how many matches from the top the caller
 * shows, and the search scores by similarity only the tiers that start within it. `titleOnly`
 * leaves out the matches by similarity and by Item Entry.
 */
export function itemSearch(
  tx: ReadTx,
  userId: string,
  search: string | undefined,
  { reach, titleOnly = false }: { readonly reach: number; readonly titleOnly?: boolean },
) {
  const columns = getTableColumns(item);
  const { id, externalId, title, createdAt } = columns;
  const listed = and(eq(item.ownerId, userId), eq(item.source, "mfc"), isNotNull(externalId));
  const newestFirst = [
    [createdAt, "desc"],
    [id, "desc"],
  ] as const;
  if (!search) {
    return {
      matches: tx.select(columns).from(item).where(listed).as("item"),
      orderBy: newestFirst,
    };
  }

  const isDigits = /^\d+$/.test(search);
  const titleContains = ilike(searchedText(title, search), containing(search));
  const nameContains = ilike(searchedText(entry.name, search), containing(search));
  const hasExternalId = isDigits
    ? sql`${externalId}::text = ${String(Number(search))}`
    : sql`FALSE`;
  const startsExternalId = isDigits ? sql`${externalId}::text LIKE ${`${search}%`}` : sql`FALSE`;
  const hasFoundId = or(hasExternalId, startsExternalId);

  // A text without these one or two letters shares at most a quarter of its trigrams with them, below
  // the 0.3 that `%` asks for, so `%` would only repeat the matches that contain them.
  // The subquery hides the text from the planner. When it sees the text it expects a few matches, so
  // it reads the trigram index alone and rechecks every user's titles.
  const isLike = (text: AnyPgColumn) =>
    /^[\p{L}\p{N}]{1,2}$/u.test(search) ? sql`FALSE` : sql`${text} % (SELECT ${search}::text)`;

  const idTier = sql`CASE WHEN ${hasExternalId} THEN 0 ELSE 1 END`;
  const titleTier = sql`CASE WHEN LOWER(${title}) = LOWER(${search}) THEN 2 ELSE 3 END`;
  const ofEntries = (match: SQL | undefined) =>
    tx
      .select({ id: entry_to_item.itemId })
      .from(entry_to_item)
      .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
      .where(and(eq(entry.ownerId, userId), eq(entry.source, "mfc"), match));

  /** One read of the viewer's Items that tests each against every match. */
  const inOnePass = (match: SQL | undefined) =>
    tx
      .select({
        ...columns,
        tier: sql<number>`CASE
          WHEN ${hasFoundId} THEN ${idTier}
          WHEN ${titleContains} THEN ${titleTier}
          WHEN ${isLike(title)} THEN 4
          WHEN ${inArray(id, ofEntries(nameContains))} THEN 5
          ELSE 6
        END`.as("tier"),
        ahead: sql<number>`0`.as("ahead"),
      })
      .from(item)
      .where(and(listed, match))
      .as("item");

  /**
   * One read per match, so that each can use its own index, then the Items they found. `ahead`
   * counts the matches in better tiers.
   */
  const byIndex = () => {
    const itemsWhere = (match: SQL | undefined, tier: SQL) =>
      tx
        .select({ id, tier: sql<number>`${tier}`.as("tier") })
        .from(item)
        .where(and(eq(item.ownerId, userId), match));
    const itemsOfEntriesWhere = (match: SQL | undefined, tier: SQL) => {
      const linked = ofEntries(match).as("linked");
      return tx.select({ id: linked.id, tier: sql<number>`${tier}`.as("tier") }).from(linked);
    };
    const hits = unionAll(
      itemsWhere(hasFoundId, idTier),
      itemsWhere(titleContains, titleTier),
      itemsWhere(isLike(title), sql`4`),
      itemsOfEntriesWhere(nameContains, sql`5`),
      itemsOfEntriesWhere(isLike(entry.name), sql`6`),
    ).as("hits");
    const best = tx
      .select({ id: hits.id, tier: sql<number>`MIN(${hits.tier})`.as("tier") })
      .from(hits)
      .groupBy(hits.id)
      .as("best");
    return tx
      .select({
        ...columns,
        tier: best.tier,
        ahead: sql<number>`RANK() OVER (ORDER BY ${best.tier}) - 1`.as("ahead"),
      })
      .from(best)
      .innerJoin(item, eq(id, best.id))
      .where(listed)
      .as("item");
  };

  const titled = or(hasFoundId, titleContains);
  const named = inArray(id, ofEntries(or(nameContains, isLike(entry.name))));
  const matched = titleOnly ? titled : or(titled, isLike(title), named);
  const matches = holdsTrigram(search) && !titleOnly ? byIndex() : inOnePass(matched);
  const similarity = sql<number>`CASE
      WHEN ${matches.ahead} >= ${reach} THEN NULL
      WHEN POSITION(' ' || LOWER(${search}) || ' ' IN ' ' || LOWER(${title}) || ' ') > 0 THEN 1
      ELSE GREATEST(SIMILARITY(${title}, ${search}), WORD_SIMILARITY(${search}, ${title}))
    END`;
  const isShort = [...search].length <= 2;

  return {
    matches,
    orderBy: [
      [matches.tier, "asc"],
      ...(isShort ? [] : [[similarity, "desc"] as const]),
      ...newestFirst,
    ] as const,
  };
}
