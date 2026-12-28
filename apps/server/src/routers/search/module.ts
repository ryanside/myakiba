import { and, asc, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { collection, entry, entry_to_item, item, list, order } from "@myakiba/db/schema/figure";
import type {
  ItemDatabaseItem,
  ItemDatabaseSearch,
  ItemDatabaseSearchResponse,
  SearchCommandData,
  SearchEntriesQuery,
  SearchEntryResult,
  SearchOrderIdAndTitle,
  SearchOrdersQuery,
  SuggestedEntriesResponse,
} from "@myakiba/contracts/search/schema";
import type { ReadTx } from "@myakiba/db/tx";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import { itemSummaryColumns } from "@/lib/item-summaries";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { Result } from "better-result";
import { paginateBy, prepared, query } from "@/domain/kernel";
import { SEARCH_LIST_RESULT_LIMIT, SEARCH_RESULT_LIMIT, SUGGESTED_ENTRY_LIMIT } from "./model";
import { itemSearch } from "./item-search";
import { itemImageSql } from "@/lib/item-image-url";
import { latestRelease } from "@/lib/latest-release";
import {
  containing,
  trigramIndexNarrows,
  searchedText,
  withoutTrigramIndex,
} from "@/lib/searched-text";
import { listOrder } from "@/routers/lists/module";

const ownedUses = sql<number>`COUNT(${collection.id})::integer`;
const nameIsSearch = sql`LOWER(${entry.name}) = LOWER(${sql.placeholder("exact")})`;

const characterRows = (pool: ReadTx, name: AnyPgColumn | SQL) =>
  pool
    .select({ entryId: entry.id, name: entry.name, ownedCount: ownedUses })
    .from(entry)
    .innerJoin(entry_to_item, eq(entry_to_item.entryId, entry.id))
    .leftJoin(
      collection,
      and(
        eq(collection.itemId, entry_to_item.itemId),
        eq(collection.userId, sql.placeholder("userId")),
        eq(collection.status, "Owned"),
      ),
    )
    .where(
      and(
        ilike(name, sql.placeholder("search")),
        eq(entry.ownerId, sql.placeholder("userId")),
        eq(entry.source, "mfc"),
        eq(entry.category, "Characters"),
      ),
    )
    .groupBy(entry.id, entry.name)
    .orderBy(desc(nameIsSearch), desc(ownedUses), asc(entry.name), asc(entry.id))
    .limit(SEARCH_RESULT_LIMIT);

const characterResultsRead = prepared("search_characters", (pool) =>
  characterRows(pool, entry.name),
);
const shortCharacterResultsRead = prepared("search_characters_short", (pool) =>
  characterRows(pool, withoutTrigramIndex(entry.name)),
);

const orderResultsRead = prepared("search_orders", (pool) =>
  pool
    .select({
      orderId: order.id,
      orderTitle: order.title,
      itemImages: sql<string[]>`(${orderPreviewImagesSql})[1:4]`,
      shop: order.shop,
      status: order.status,
      paid: order.paid,
    })
    .from(order)
    .where(
      and(
        ilike(order.title, sql.placeholder("search")),
        eq(order.userId, sql.placeholder("userId")),
      ),
    )
    .orderBy(desc(order.createdAt), desc(order.id))
    .limit(SEARCH_RESULT_LIMIT),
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

async function topItems(tx: ReadTx, userId: string, search: string) {
  const { byTitleOrMfcId, where, orderBy, uniqueKey } = itemSearch(tx, userId, search);
  const read = (matches: typeof where) =>
    tx
      .select({
        itemId: item.id,
        externalId: sql<number>`${item.externalId}`,
        title: item.title,
        image: itemImageSql().as("image"),
        category: item.category,
        ...itemSummaryColumns(tx, userId),
      })
      .from(item)
      .where(matches)
      .orderBy(
        ...[...orderBy, uniqueKey].map(([by, direction]) => (direction === "asc" ? asc : desc)(by)),
      )
      .limit(SEARCH_RESULT_LIMIT);
  const top = await read(byTitleOrMfcId);
  return top.length === SEARCH_RESULT_LIMIT ? top : read(where);
}

export const Search = {
  command: query(
    { action: "search.command", internalErrorMessage: "Failed to search" },
    async (scope, input: { readonly search: string }) => {
      scope.log.set({ search: { query: input.search } });
      const { userId } = scope.viewer;
      const values = { search: containing(input.search), userId };
      const [itemResults, characterResults, orderResults, listResults] = await Promise.all([
        topItems(scope.pool, userId, input.search),
        scope.read(
          trigramIndexNarrows(input.search) ? characterResultsRead : shortCharacterResultsRead,
          {
            ...values,
            exact: input.search,
          },
        ),
        scope.read(orderResultsRead, values),
        scope.read(listResultsRead, values),
      ]);

      const searchData: SearchCommandData = {
        itemResults,
        characterResults,
        orderResults,
        listResults,
      };
      const result = { searchData };
      scope.log.set({
        search: {
          itemCount: itemResults.length,
          characterCount: characterResults.length,
          orderCount: orderResults.length,
          listCount: listResults.length,
        },
      });
      return Result.ok(result);
    },
  ),

  items: query(
    { action: "search.items", internalErrorMessage: "Failed to search item database" },
    async (scope, input: ItemDatabaseSearch) => {
      scope.log.set({
        query: { search: input.query, page: input.page, pageSize: input.pageSize },
      });
      const offset = (input.page - 1) * input.pageSize;

      const newest = latestRelease(scope.pool);
      const release = scope.pool
        .select({
          summary: sql`jsonb_build_object('date', ${newest.date}, 'price', ${newest.price}, 'priceCurrency', ${newest.priceCurrency})`,
        })
        .from(newest);

      const { where, orderBy, uniqueKey } = itemSearch(
        scope.pool,
        scope.viewer.userId,
        input.query,
      );
      // Postgres runs a subquery in the select list after the sort, for the rows up to the page's end
      // alone. A join would read the releases of every match.
      const select = {
        itemId: item.id,
        externalId: sql<number>`${item.externalId}`,
        title: item.title,
        image: itemImageSql().as("image"),
        category: item.category,
        latestRelease: sql<ItemDatabaseItem["latestRelease"]>`(${release})`,
        ...itemSummaryColumns(scope.pool, scope.viewer.userId),
      };
      const { items, totalCount } = await paginateBy(
        { limit: input.pageSize, offset },
        {
          select,
          rows: (fields: typeof select) =>
            scope.pool.select(fields).from(item).where(where).$dynamic(),
          orderBy,
          uniqueKey,
        },
      );

      const result: ItemDatabaseSearchResponse = { items: [...items], totalCount };
      scope.log.set({ result: { count: items.length, totalCount } });
      return Result.ok(result);
    },
  ),

  entries: query(
    { action: "search.entries", internalErrorMessage: "Failed to search entries" },
    async (scope, input: SearchEntriesQuery) => {
      const { search, limit = DEFAULT_LIMIT, offset = 0 } = input;
      scope.log.set({ query: { search: input.search, limit: input.limit, offset: input.offset } });
      const entries: SearchEntryResult[] = await scope.pool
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
            ilike(searchedText(entry.name, search), containing(search)),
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

  entryNames: query(
    { action: "search.entries.names", internalErrorMessage: "Failed to load entry names" },
    async (scope, input: { readonly ids: string[] }) => {
      const entries: SearchEntryResult[] = await scope.pool
        .select({ id: entry.id, name: entry.name, category: entry.category })
        .from(entry)
        .where(and(eq(entry.ownerId, scope.viewer.userId), inArray(entry.id, input.ids)));

      scope.log.set({ result: { count: entries.length } });
      return Result.ok({ entries });
    },
  ),

  suggestedEntries: query(
    {
      action: "search.entries.suggested",
      internalErrorMessage: "Failed to load your most used entries",
    },
    async (scope) => {
      const userId = scope.viewer.userId;
      const linkCounts = scope.pool
        .select({
          entryId: entry_to_item.entryId,
          uses: sql<number>`COUNT(*)::integer`.as("uses"),
        })
        .from(collection)
        .innerJoin(entry_to_item, eq(collection.itemId, entry_to_item.itemId))
        .where(and(eq(collection.userId, userId), eq(collection.status, "Owned")))
        .groupBy(entry_to_item.entryId)
        .as("entry_uses");
      const entries = await scope.pool
        .select({
          id: entry.id,
          name: entry.name,
          category: entry.category,
          uses: linkCounts.uses,
        })
        .from(linkCounts)
        .innerJoin(entry, eq(entry.id, linkCounts.entryId))
        .where(and(eq(entry.ownerId, userId), eq(entry.source, "mfc")))
        .orderBy(desc(linkCounts.uses), asc(entry.name), asc(entry.id))
        .limit(SUGGESTED_ENTRY_LIMIT);

      scope.log.set({ result: { count: entries.length } });
      const result: SuggestedEntriesResponse = { entries };
      return Result.ok(result);
    },
  ),

  orders: query(
    { action: "search.orders", internalErrorMessage: "Failed to search orders" },
    async (scope, input: SearchOrdersQuery) => {
      const { title, limit = DEFAULT_LIMIT, offset = 0 } = input;
      scope.log.set({ query: { title: input.title, limit: input.limit, offset: input.offset } });
      const orderIdsAndTitles: SearchOrderIdAndTitle[] = await scope.pool
        .select({
          id: order.id,
          title: order.title,
          images: sql<string[]>`(${orderPreviewImagesSql})[1:4]`,
        })
        .from(order)
        .where(
          and(
            eq(order.userId, scope.viewer.userId),
            title ? ilike(order.title, containing(title)) : undefined,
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
