import type { Query } from "@tanstack/react-query";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import { Result } from "better-result";
import { FILL_FIELD } from "@/lib/fill-fields";
import {
  deleteCollectionItems,
  fillCollectionItems,
  getCollectionIds,
  getCollectionRows,
  moveCollectionItems,
  updateCollectionItem,
} from "@/queries/collection";
import { moveItem, splitOrders } from "@/queries/orders";
import { shownMessageOf } from "../api";
import type { ApiFailure } from "../api";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, messageAs, rootedRead } from "../client";
import { movedToTrash } from "../deleted-words";
import { confirmItemEdit, ITEM_EDITS } from "../item-edits";
import type { ItemEdit } from "../item-edits";
import { dropIds, KEPT_FOR_BACK_MS, loadOrdered, rowsById } from "../ordered-list";
import { offersUndo } from "../undo";
import { manualOrderCommand } from "../manual-order";
import { isManual } from "@/lib/filters";

type ItemRelatedCollectionData = { readonly collection: readonly { readonly id: string }[] };

const isItemRelatedCollection = (query: Query) =>
  query.queryKey[0] === "item" && query.queryKey[2] === "itemRelatedCollection";

export const COLLECTION_IDS_KEY = ["collection", "ids"] as const;
const rowKey = (id: string) => ["collection", "row", id] as const;

export function collectionListInput({
  sort,
  order,
  undated,
  ...rest
}: CollectionFilters): CollectionFilters {
  const filters = undated ? { ...rest, undated } : rest;
  return isManual(sort) ? filters : { ...filters, sort, order };
}

export const COLLECTION_ROW_FAILED = "Couldn't load this item.";

export const collection = {
  ids: rootedRead("collection", {
    key: (filters: CollectionFilters) => [...COLLECTION_IDS_KEY, filters] as const,
    load: (filters, context) =>
      loadOrdered(getCollectionIds(filters), context, ({ id }: CollectionItem) => rowKey(id)),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
  }),
  row: rootedRead<"collection", string, CollectionItem, ApiFailure>("collection", {
    key: rowKey,
    ...rowsById(getCollectionRows, ({ id }) => id, "Collection item not found"),
  }),
};

export const updateCollectionItemCommand = defineCommand({
  name: ITEM_EDITS,
  invalidates: collectionWriteFamilies,
  refetchBy: "unawaited",
  persist: ({ change }: ItemEdit) => updateCollectionItem(change),
  saved: async (queryClient, edit) => confirmItemEdit(queryClient, edit),
  successTitle: () => "Collection updated",
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to update collection item. Please try again."),
  }),
});

export const COLLECTION_MOVES = "collection-moves";

export const moveCollectionItemsCommand = manualOrderCommand({
  queue: COLLECTION_MOVES,
  families: ["collection"],
  lists: () => [COLLECTION_IDS_KEY],
  arranged: () => collection.ids.key({}),
  persist: moveCollectionItems,
  failureTitle: "Failed to move items",
});

export const deleteCollectionItemsCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ ids }: { readonly ids: readonly string[] }) => deleteCollectionItems([...ids]),
  optimistic: async (queryClient, { ids }) => {
    const idSet = new Set(ids);

    await queryClient.cancelQueries({ predicate: isItemRelatedCollection });
    const previousItemRelated = queryClient.getQueriesData<ItemRelatedCollectionData>({
      predicate: isItemRelatedCollection,
    });
    queryClient.setQueriesData<ItemRelatedCollectionData>(
      { predicate: isItemRelatedCollection },
      (old) =>
        old ? { ...old, collection: old.collection.filter((item) => !idSet.has(item.id)) } : old,
    );
    const showIds = await dropIds(queryClient, COLLECTION_IDS_KEY, idSet);

    return Result.ok(() => {
      showIds();
      for (const [queryKey, data] of previousItemRelated) {
        queryClient.setQueryData(queryKey, data);
      }
    });
  },
  sentOnce: offersUndo(movedToTrash({ one: "item", many: "items" })),
  failureToast: () => ({ title: "Failed to delete collection item(s). Please try again." }),
});

export const fillCollectionItemsCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ ids, fill }: { readonly ids: readonly string[]; readonly fill: ItemFill }) =>
    fillCollectionItems(ids, fill),
  successTitle: ({ ids, fill }) =>
    `Filled ${FILL_FIELD[fill.field].label} on ${ids.length === 1 ? "1 item" : `${ids.length} items`}`,
  failureToast: messageAs("title", () => "Failed to fill collection items"),
});

export const assignToOrderCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    targetOrderId,
    collectionIds,
    orderIds,
  }: {
    readonly targetOrderId: string;
    readonly collectionIds: ReadonlySet<string>;
    readonly orderIds?: ReadonlySet<string>;
  }) => moveItem(targetOrderId, collectionIds, orderIds),
  successTitle: ({ collectionIds }) =>
    collectionIds.size === 1
      ? "Order assigned"
      : `Successfully assigned ${collectionIds.size} items to an order`,
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to assign items to an order. Please try again."),
  }),
});

export const assignToNewOrderCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({
    values,
    collectionIds,
  }: {
    readonly values: NewOrder;
    readonly collectionIds: ReadonlySet<string>;
  }) => splitOrders(values, collectionIds),
  successTitle: ({ collectionIds }) =>
    collectionIds.size === 1
      ? "Order assigned"
      : `Successfully assigned ${collectionIds.size} items to a new order`,
  failureToast: (_input, failure) => ({
    title: shownMessageOf(failure, "Failed to assign items to a new order. Please try again."),
  }),
});
