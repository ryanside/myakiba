import { call } from "@/data/api";
import { onToday } from "@/hooks/use-today";
import { app } from "@/lib/treaty-client";
import type { CollectionItemEdit } from "@myakiba/contracts/collection/fields";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";

/** A Collection Item and the fields of it to write. A field left out keeps its saved value. */
export type CollectionItemChange = CollectionItemEdit & { readonly id: string };

export function getCollection(filters: CollectionFilters) {
  const queryParams = {
    ...filters,
    limit: filters.limit ?? DEFAULT_LIMIT,
    offset: filters.offset ?? 0,
    sort: filters.sort ?? "createdAt",
    order: filters.order ?? "desc",
  };

  return call(
    app.api.collection.get({
      query: queryParams,
    }),
    { fallback: "Failed to get collection", empty: "Failed to get collection" },
  );
}

export function deleteCollectionItems(ids: string[]) {
  return call(app.api.collection.delete({ ids }), {
    fallback: "Failed to delete collection items",
  });
}

export function updateCollectionItem({ id, ...edit }: CollectionItemChange) {
  return call(app.api.collection({ id }).put(edit, onToday()), {
    fallback: "Failed to update collection item",
  });
}

export function fillCollectionItems(ids: readonly string[], fill: ItemFill) {
  return call(app.api.collection.fill.put({ ids: [...ids], fill }, onToday()), {
    fallback: "Failed to fill collection items",
  });
}
