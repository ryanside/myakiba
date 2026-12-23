import { call } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { onToday } from "@/hooks/use-today";
import { app } from "@/lib/treaty-client";
import type { CollectionItemEdit } from "@myakiba/contracts/collection/fields";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { CollectionItem, OrderedCollection } from "@myakiba/contracts/collection/types";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { Result } from "better-result";

/** A Collection Item and the fields of it to write. A field left out keeps its saved value. */
export type CollectionItemChange = CollectionItemEdit & { readonly id: string };

const LOAD_FAILED = {
  fallback: "Failed to get collection",
  empty: "Failed to get collection",
} as const;

export function getCollectionIds(
  filters: CollectionFilters,
): Promise<Result<OrderedCollection, ApiFailure>> {
  const { sort = "manual", order = "desc" } = filters;
  return call(app.api.collection.ids.get({ query: { ...filters, sort, order } }), LOAD_FAILED);
}

export function getCollectionRows(
  ids: readonly string[],
): Promise<Result<readonly CollectionItem[], ApiFailure>> {
  return call(app.api.collection.rows.get({ query: { ids: [...ids] } }), LOAD_FAILED);
}

export function moveCollectionItems(move: PositionOrderInput) {
  return call(app.api.collection.order.put(move), { fallback: "Failed to move items" });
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
