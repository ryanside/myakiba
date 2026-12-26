import type {
  ItemDatabaseSearch,
  ItemDatabaseSearchResponse,
  SearchCommandData,
  SearchEntriesQuery,
  SearchEntriesResponse,
  SearchOrdersQuery,
  SearchOrdersResponse,
  SuggestedEntriesResponse,
} from "@myakiba/contracts/search/schema";
import { Result } from "better-result";
import { dataOf } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { app } from "@/lib/treaty-client";

export function searchCommandResults(
  search: string,
): Promise<Result<SearchCommandData, ApiFailure>> {
  return dataOf(app.api.search.command.get({ query: { search } }), "Failed to search").then(
    Result.map(({ searchData }) => searchData),
  );
}

export function getItemDatabaseItems(
  params: ItemDatabaseSearch,
): Promise<Result<ItemDatabaseSearchResponse, ApiFailure>> {
  return dataOf(
    app.api.search.items.get({
      query: params,
    }),
    "Failed to search item database",
  );
}

export function searchEntries(
  params: SearchEntriesQuery,
): Promise<Result<SearchEntriesResponse, ApiFailure>> {
  return dataOf(
    app.api.search.entries.get({
      query: params,
    }),
    "Failed to search entries",
  );
}

export function getEntryNames(
  ids: readonly string[],
): Promise<Result<SearchEntriesResponse, ApiFailure>> {
  return dataOf(
    app.api.search.entries.names.get({ query: { ids: [...ids] } }),
    "Failed to load entry names",
  );
}

export function getSuggestedEntries(): Promise<Result<SuggestedEntriesResponse, ApiFailure>> {
  return dataOf(app.api.search.entries.suggested.get(), "Failed to load your most used entries");
}

export function searchOrders(
  params: SearchOrdersQuery,
): Promise<Result<SearchOrdersResponse, ApiFailure>> {
  return dataOf(
    app.api.search.orders.get({
      query: params,
    }),
    "Failed to search orders",
  );
}
