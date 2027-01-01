import type {
  ItemDatabaseSearch,
  ItemDatabaseSearchResponse,
  SearchEntryResult,
} from "@myakiba/contracts/search/schema";
import { DEFAULT_PAGE_SIZE } from "@myakiba/contracts/shared/constants";
import { useQueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import {
  getEntryNames,
  getItemDatabaseItems,
  getSuggestedEntries,
  searchCommandResults,
  searchEntries,
  searchOrders,
} from "@/queries/search";
import { offsetAfterLoaded, rootedInfiniteRead, rootedRead, shiftedBy } from "../client";
import { KEPT_FOR_BACK_MS } from "../ordered-list";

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
    keepPrevious: () => true,
    staleTime: 30_000,
  }),
  itemDatabasePages: rootedInfiniteRead("itemDatabase", {
    key: ({ query }: Pick<ItemDatabaseSearch, "query">) =>
      ["item-database-items", "pages", { query }] as const,
    loadPage: ({ query }, offset) =>
      getItemDatabaseItems({
        query,
        page: offset / DEFAULT_PAGE_SIZE + 1,
        pageSize: DEFAULT_PAGE_SIZE,
      }),
    nextOffset: offsetAfterLoaded,
    hasShifted: shiftedBy(({ items }: ItemDatabaseSearchResponse) =>
      items.map(({ itemId }) => itemId),
    ),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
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
  entryNames: rootedRead("entries", {
    key: (ids: readonly string[] = []) => ["entry-names", ids] as const,
    load: async (ids) =>
      ids === undefined || ids.length === 0 ? Result.ok({ entries: [] }) : getEntryNames(ids),
    keepPrevious: () => true,
    staleTime: 1000 * 60 * 5,
  }),
  suggestedEntries: rootedRead("entryUses", {
    key: () => ["entry-uses"] as const,
    load: getSuggestedEntries,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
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

/** Names a picked entry at once, where a filter would otherwise read "Loading..." until the server answers. */
export function useNamePickedEntry() {
  const queryClient = useQueryClient();
  return (chosen: readonly string[], { id, name, category }: SearchEntryResult): void => {
    const named = queryClient.getQueryData(searches.entryNames.options(chosen).queryKey);
    if (chosen.length > 0 && named === undefined) return;
    queryClient.setQueryData(searches.entryNames.options([...chosen, id]).queryKey, {
      entries: [...(named?.entries ?? []), { id, name, category }],
    });
  };
}
