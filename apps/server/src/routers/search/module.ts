import { and, asc, desc, eq, exists, ilike, inArray, isNotNull, or, sql } from "drizzle-orm";
import {
  collection,
  entry,
  entry_to_item,
  item,
  item_release,
  list,
  order,
} from "@myakiba/db/schema/figure";
import type {
  ItemDatabaseSearch,
  ItemDatabaseSearchResponse,
  SearchCommandData,
  SearchEntriesQuery,
  SearchEntryResult,
  SearchOrderIdAndTitle,
  SearchOrdersQuery,
  SuggestedEntriesResponse,
} from "@myakiba/contracts/search/schema";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import { itemSummaryColumns } from "@/lib/item-summaries";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { Result } from "better-result";
import { paginateBy, prepared, query } from "@/domain/kernel";
import {
  SEARCH_COLLECTION_RESULT_LIMIT,
  SEARCH_LIST_RESULT_LIMIT,
  SEARCH_ORDER_RESULT_LIMIT,
  SUGGESTED_ENTRY_LIMIT,
} from "./model";
import { itemImageSql } from "@/lib/item-image-url";
import { releaseDateOf } from "@/lib/release-date";
import { listOrder } from "@/routers/lists/module";

const latestOwnedAt = sql<Date>`max(${collection.createdAt})`;

const collectionResultsRead = prepared("search_collection", (pool) =>
  pool
    .select({
      itemId: item.id,
      itemExternalId: item.externalId,
      itemTitle: item.title,
      itemImage: itemImageSql().as("item_image"),
      itemCategory: item.category,
    })
    .from(collection)
    .innerJoin(item, eq(collection.itemId, item.id))
    .where(
      and(
        ilike(item.title, sql.placeholder("search")),
        eq(collection.userId, sql.placeholder("userId")),
      ),
    )
    .groupBy(
      item.id,
      item.externalId,
      item.title,
      item.legacyImageUrl,
      item.imageKey,
      item.category,
    )
    .orderBy(desc(latestOwnedAt), desc(item.id))
    .limit(SEARCH_COLLECTION_RESULT_LIMIT),
);

const orderResultsRead = prepared("search_orders", (pool) =>
  pool
    .select({
      orderId: order.id,
      orderTitle: order.title,
      itemImages: sql<string[]>`(${orderPreviewImagesSql})[1:4]`,
    })
    .from(order)
    .where(
      and(
        ilike(order.title, sql.placeholder("search")),
        eq(order.userId, sql.placeholder("userId")),
      ),
    )
    .orderBy(desc(order.createdAt), desc(order.id))
    .limit(SEARCH_ORDER_RESULT_LIMIT),
);

const listResultsRead = prepared("search_lists", (pool) =>
  pool
    .select({ listId: list.id, listTitle: list.title })
    .from(list)
    .where(
      and(ilike(list.title, sql.placeholder("search")), eq(list.userId, sql.placeholder("userId"))),
    )
    .orderBy(...listOrder)
    .limit(SEARCH_LIST_RESULT_LIMIT),
);

export const Search = {
  command: query(
    { action: "search.command", failure: "Failed to search" },
    async (scope, input: { readonly search: string }) => {
      scope.log.set({ search: { query: input.search } });
      const values = { search: `%${input.search}%`, userId: scope.viewer.userId };
      const [collectionResults, orderResults, listResults] = await Promise.all([
        scope.read(collectionResultsRead, values),
        scope.read(orderResultsRead, values),
        scope.read(listResultsRead, values),
      ]);

      const searchData: SearchCommandData = { collectionResults, orderResults, listResults };
      const result = { searchData };
      scope.log.set({
        search: {
          resultCount: collectionResults.length + orderResults.length + listResults.length,
          collectionCount: collectionResults.length,
          orderCount: orderResults.length,
          listCount: listResults.length,
        },
      });
      return Result.ok(result);
    },
  ),

  items: query(
    { action: "search.items", failure: "Failed to search item database" },
    async (scope, input: ItemDatabaseSearch) => {
      scope.log.set({
        query: { search: input.query, page: input.page, pageSize: input.pageSize },
      });
      const normalizedSearch = input.query?.trim();
      const offset = (input.page - 1) * input.pageSize;

      const latestRelease = scope.tx
        .select({
          date: item_release.date,
          released: releaseDateOf(item_release.date, item_release.datePrecision).as("released"),
          price: item_release.price,
          priceCurrency: item_release.priceCurrency,
        })
        .from(item_release)
        .where(eq(item_release.itemId, item.id))
        .orderBy(desc(item_release.date), desc(item_release.createdAt), desc(item_release.id))
        .limit(1)
        .as("latest_release");

      const parsedExternalId =
        normalizedSearch && /^\d+$/.test(normalizedSearch) ? Number(normalizedSearch) : undefined;
      const exactExternalIdMatch =
        parsedExternalId !== undefined && Number.isSafeInteger(parsedExternalId)
          ? eq(item.externalId, parsedExternalId)
          : sql`FALSE`;
      const externalIdPrefixMatch = normalizedSearch
        ? sql`${item.externalId}::text LIKE ${`${normalizedSearch}%`}`
        : sql`FALSE`;
      const titleExactMatch = normalizedSearch
        ? sql`LOWER(${item.title}) = LOWER(${normalizedSearch})`
        : sql`FALSE`;
      const titleSubstringMatch = normalizedSearch
        ? ilike(item.title, `%${normalizedSearch}%`)
        : sql`FALSE`;
      const titleFuzzyMatch = normalizedSearch
        ? sql`${item.title} % ${normalizedSearch}`
        : sql`FALSE`;

      const entrySubstringMatch = normalizedSearch
        ? exists(
            scope.tx
              .select({ entryId: entry_to_item.entryId })
              .from(entry_to_item)
              .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
              .where(
                and(
                  eq(entry_to_item.itemId, item.id),
                  eq(entry.source, "mfc"),
                  ilike(entry.name, `%${normalizedSearch}%`),
                ),
              ),
          )
        : sql`FALSE`;
      const entryFuzzyMatch = normalizedSearch
        ? exists(
            scope.tx
              .select({ entryId: entry_to_item.entryId })
              .from(entry_to_item)
              .innerJoin(entry, eq(entry_to_item.entryId, entry.id))
              .where(
                and(
                  eq(entry_to_item.itemId, item.id),
                  eq(entry.source, "mfc"),
                  sql`${entry.name} % ${normalizedSearch}`,
                ),
              ),
          )
        : sql`FALSE`;

      const searchFilter = normalizedSearch
        ? or(
            exactExternalIdMatch,
            externalIdPrefixMatch,
            titleExactMatch,
            titleSubstringMatch,
            titleFuzzyMatch,
            entrySubstringMatch,
            entryFuzzyMatch,
          )
        : undefined;
      const relevance = sql<number>`CASE
      WHEN ${exactExternalIdMatch} THEN 0
      WHEN ${externalIdPrefixMatch} THEN 1
      WHEN ${titleExactMatch} THEN 2
      WHEN ${titleSubstringMatch} THEN 3
      WHEN ${titleFuzzyMatch} THEN 4
      WHEN ${entrySubstringMatch} THEN 5
      WHEN ${entryFuzzyMatch} THEN 6
      ELSE 7
    END`;
      const titleSimilarity = normalizedSearch
        ? sql<number>`GREATEST(
          SIMILARITY(${item.title}, ${normalizedSearch}),
          WORD_SIMILARITY(${normalizedSearch}, ${item.title})
        )`
        : sql<number>`0`;
      const select = {
        itemId: item.id,
        externalId: sql<number>`${item.externalId}`,
        title: item.title,
        image: itemImageSql().as("image"),
        category: item.category,
        releaseDate: latestRelease.released,
        releasePrice: latestRelease.price,
        releasePriceCurrency: latestRelease.priceCurrency,
        ...itemSummaryColumns(scope.tx, scope.viewer.userId),
      };
      const rows = (fields: typeof select) =>
        scope.tx
          .select(fields)
          .from(item)
          .leftJoinLateral(latestRelease, sql`TRUE`)
          .where(
            and(
              eq(item.ownerId, scope.viewer.userId),
              eq(item.source, "mfc"),
              isNotNull(item.externalId),
              searchFilter,
            ),
          )
          .$dynamic();
      const page = await paginateBy(
        scope,
        { limit: input.pageSize, offset },
        {
          select,
          rows,
          orderBy: [
            ...(normalizedSearch
              ? ([
                  [relevance, "asc"],
                  [titleSimilarity, "desc"],
                ] as const)
              : []),
            [item.createdAt, "desc"],
            [item.id, "desc"],
          ],
        },
      );

      const result: ItemDatabaseSearchResponse = {
        items: page.items.map((row) => ({
          itemId: row.itemId,
          externalId: row.externalId,
          title: row.title,
          image: row.image,
          category: row.category,
          latestRelease: row.releaseDate
            ? {
                date: row.releaseDate,
                price: row.releasePrice,
                priceCurrency: row.releasePriceCurrency,
              }
            : null,
          collectionCount: row.collectionCount,
          onOrderCount: row.onOrderCount,
          wishlisted: row.wishlisted,
        })),
        totalCount: page.totalCount,
      };
      scope.log.set({ result: { count: result.items.length, totalCount: result.totalCount } });
      return Result.ok(result);
    },
  ),

  entries: query(
    { action: "search.entries", failure: "Failed to search entries" },
    async (scope, input: SearchEntriesQuery) => {
      const { search, limit = DEFAULT_LIMIT, offset = 0 } = input;
      scope.log.set({ query: { search: input.search, limit: input.limit, offset: input.offset } });
      const entries: SearchEntryResult[] = await scope.tx
        .select({
          id: entry.id,
          name: entry.name,
          category: entry.category,
        })
        .from(entry)
        .where(
          and(
            eq(entry.ownerId, scope.viewer.userId),
            eq(entry.source, "mfc"),
            ilike(entry.name, `%${search}%`),
          ),
        )
        .orderBy(asc(entry.name), asc(entry.id))
        .limit(limit)
        .offset(offset);

      scope.log.set({ result: { count: entries.length } });
      const result = { entries };
      return Result.ok(result);
    },
  ),

  /** The viewer's Item Entries with these ids. An id that is not theirs is left out. */
  entryNames: query(
    { action: "search.entries.names", failure: "Failed to load entry names" },
    async (scope, input: { readonly ids: string[] }) => {
      const entries: SearchEntryResult[] = await scope.tx
        .select({ id: entry.id, name: entry.name, category: entry.category })
        .from(entry)
        .where(and(eq(entry.ownerId, scope.viewer.userId), inArray(entry.id, input.ids)));

      scope.log.set({ result: { count: entries.length } });
      return Result.ok({ entries });
    },
  ),

  /** The viewer's Item Entries ranked by how many of their Owned Collection Items, which the Collection page lists, link to each. */
  suggestedEntries: query(
    { action: "search.entries.suggested", failure: "Failed to load your most used entries" },
    async (scope) => {
      const userId = scope.viewer.userId;
      const uses = sql<number>`COUNT(*)::integer`;
      const entries = await scope.tx
        .select({ id: entry.id, name: entry.name, category: entry.category, uses })
        .from(entry)
        .innerJoin(entry_to_item, eq(entry_to_item.entryId, entry.id))
        .innerJoin(collection, eq(collection.itemId, entry_to_item.itemId))
        .where(
          and(
            eq(entry.ownerId, userId),
            eq(entry.source, "mfc"),
            eq(collection.userId, userId),
            eq(collection.status, "Owned"),
          ),
        )
        .groupBy(entry.id, entry.name, entry.category)
        .orderBy(desc(uses), asc(entry.name), asc(entry.id))
        .limit(SUGGESTED_ENTRY_LIMIT);

      scope.log.set({ result: { count: entries.length } });
      const result: SuggestedEntriesResponse = { entries };
      return Result.ok(result);
    },
  ),

  orders: query(
    { action: "search.orders", failure: "Failed to search orders" },
    async (scope, input: SearchOrdersQuery) => {
      const { title, limit = DEFAULT_LIMIT, offset = 0 } = input;
      scope.log.set({ query: { title: input.title, limit: input.limit, offset: input.offset } });
      const orderIdsAndTitles: SearchOrderIdAndTitle[] = await scope.tx
        .select({
          id: order.id,
          title: order.title,
          images: sql<string[]>`(${orderPreviewImagesSql})[1:4]`,
        })
        .from(order)
        .where(
          and(
            eq(order.userId, scope.viewer.userId),
            title ? ilike(order.title, `%${title}%`) : undefined,
          ),
        )
        .orderBy(desc(order.createdAt), desc(order.id))
        .limit(limit)
        .offset(offset);

      const result = { orderIdsAndTitles };
      return Result.ok(result);
    },
  ),
};
