import { keepPreviousData } from "@tanstack/react-query";
import type { ItemDatabaseSearch } from "@myakiba/contracts/search/schema";
import { Result } from "better-result";
import {
  getEntryNames,
  getItemDatabaseItems,
  getSuggestedEntries,
  searchCommandResults,
  searchEntries,
  searchOrders,
} from "@/queries/search";
import { rootedInfiniteRead, rootedRead } from "../client";

const ENTRY_SEARCH_PAGE_SIZE = 20;
const ORDER_SEARCH_PAGE_SIZE = 20;

export const searches = {
  command: rootedRead("commandSearch", {
    key: (query: string) => ["app-command", "search", query.toLowerCase()] as const,
    load: searchCommandResults,
    staleTime: 30_000,
  }),
  itemDatabase: rootedRead("itemDatabase", {
    key: (params: ItemDatabaseSearch) => ["item-database-items", params] as const,
    load: getItemDatabaseItems,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  }),
  entries: rootedInfiniteRead("entries", {
    key: (entrySearch: string) => ["entries", entrySearch] as const,
    loadPage: (entrySearch, offset) =>
      searchEntries({ search: entrySearch, limit: ENTRY_SEARCH_PAGE_SIZE, offset }),
    nextOffset: (lastPage, _allPages, lastOffset) =>
      lastPage.entries.length < ENTRY_SEARCH_PAGE_SIZE
        ? undefined
        : lastOffset + ENTRY_SEARCH_PAGE_SIZE,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  /** Names the Item Entries a page's URL filters by. */
  entryNames: rootedRead("entries", {
    key: (ids: readonly string[] = []) => ["entry-names", ids] as const,
    load: async (ids) =>
      ids === undefined || ids.length === 0 ? Result.ok({ entries: [] }) : getEntryNames(ids),
    placeholderData: keepPreviousData,
    staleTime: 1000 * 60 * 5,
  }),
  /** The viewer's most used Item Entries, which a Collection Item write can reorder. */
  suggestedEntries: rootedRead("entryUses", {
    key: () => ["entry-uses"] as const,
    load: getSuggestedEntries,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  /** The move form's order picker. */
  orders: rootedInfiniteRead("orders", {
    key: (title: string) => ["orderIdsAndTitles", title] as const,
    loadPage: (title, offset) => searchOrders({ title, limit: ORDER_SEARCH_PAGE_SIZE, offset }),
    nextOffset: (lastPage, _allPages, lastOffset) =>
      lastPage.orderIdsAndTitles.length < ORDER_SEARCH_PAGE_SIZE
        ? undefined
        : lastOffset + ORDER_SEARCH_PAGE_SIZE,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
};
