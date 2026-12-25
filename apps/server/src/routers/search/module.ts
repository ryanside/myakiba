import { and, asc, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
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
import type { ReadTx } from "@myakiba/db/tx";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import { itemSummaryColumns } from "@/lib/item-summaries";
import { orderPreviewImagesSql } from "@/lib/order-preview";
import { Result } from "better-result";
import { paginateBy, prepared, query } from "@/domain/kernel";
import { SEARCH_LIST_RESULT_LIMIT, SEARCH_RESULT_LIMIT, SUGGESTED_ENTRY_LIMIT } from "./model";
import { itemSearch } from "./item-search";
import { itemImageSql } from "@/lib/item-image-url";
import { releaseDateOf } from "@/lib/release-date";
import { holdsTrigram, searchedText, withoutTrigramIndex } from "@/lib/searched-text";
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
  const { byTitleOrMfcId, where, orderBy } = itemSearch(tx, userId, search);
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
      .orderBy(...orderBy.map(([by, direction]) => (direction === "asc" ? asc : desc)(by)))
      .limit(SEARCH_RESULT_LIMIT);
  const top = await read(byTitleOrMfcId);
  return top.length === SEARCH_RESULT_LIMIT ? top : read(where);
}

export const Search = {
  command: query(
    { action: "search.command", failure: "Failed to search" },
    async (scope, input: { readonly search: string }) => {
      scope.log.set({ search: { query: input.search } });
      const { userId } = scope.viewer;
      const values = { search: `%${input.search}%`, userId };
      const [itemResults, characterResults, orderResults, listResults] = await Promise.all([
        topItems(scope.tx, userId, input.search),
        scope.read(holdsTrigram(input.search) ? characterResultsRead : shortCharacterResultsRead, {
          ...values,
          exact: input.search,
        }),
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
    { action: "search.items", failure: "Failed to search item database" },
    async (scope, input: ItemDatabaseSearch) => {
      scope.log.set({
        query: { search: input.query, page: input.page, pageSize: input.pageSize },
      });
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

      const { where, orderBy } = itemSearch(scope.tx, scope.viewer.userId, input.query);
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
          .where(where)
          .$dynamic();
      const page = await paginateBy(
        scope,
        { limit: input.pageSize, offset },
        {
          select,
          rows,
          orderBy,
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
            ilike(searchedText(entry.name, search), `%${search}%`),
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
