import type { Query, QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import type { CollectionItemChange } from "@/queries/collection";
import { patchCached } from "./row-edit";
import { savedInputs, useWaitingInputs } from "./waiting-inputs";

/**
 * Every edit of one Collection Item in the tab. They have no queue, so two of them save side by
 * side. An unsaved one lives only here: the cache holds what the server confirmed.
 */
export const ITEM_EDITS = "item-edits";

export type ItemEdit = { readonly change: CollectionItemChange };

type Row = { readonly id: string };

export function withItemEdits<Item extends Row>(item: Item, edits: readonly ItemEdit[]): Item {
  const changes = edits.filter(({ change }) => change.id === item.id).map(({ change }) => change);
  return changes.length === 0 ? item : Object.assign({}, item, ...changes);
}

/** Puts the edits a Collection Item still waits to save on the one the server confirmed. */
export function useWaitingItemEdits(): <Item extends Row>(confirmed: Item) => Item {
  const edits = useWaitingInputs<ItemEdit>(ITEM_EDITS);
  return useCallback((confirmed) => withItemEdits(confirmed, edits), [edits]);
}

/** A cached row, a page of an Order's items, or the Collection Items of an Item's page. */
type Copy = Row | { readonly items: readonly Row[] } | { readonly collection: readonly Row[] };

const holdsItems = ({ queryKey: [root, second, third] }: Query) =>
  (root === "collection" && second === "row") ||
  (root === "orderItems" && (third === "row" || third === "page")) ||
  (root === "item" && third === "itemRelatedCollection");

/** Puts a saved edit on every cached copy of its item, so it still shows if the refetch fails. */
export function confirmItemEdit(queryClient: QueryClient, edit: ItemEdit): void {
  const edits = savedInputs(queryClient, ITEM_EDITS, edit);
  const confirm = <Item extends Row>(item: Item) =>
    item.id === edit.change.id ? withItemEdits(item, edits) : item;
  for (const { queryKey } of queryClient.getQueryCache().findAll({ predicate: holdsItems })) {
    patchCached<Copy>(queryClient, queryKey, (copy) => {
      if ("items" in copy) return { ...copy, items: copy.items.map(confirm) };
      if ("collection" in copy) return { ...copy, collection: copy.collection.map(confirm) };
      return confirm(copy);
    });
  }
}
