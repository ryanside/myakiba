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
import type { CollectionItemChange } from "@/queries/collection";
import { moveItem, splitOrders } from "@/queries/orders";
import type { ApiFailure } from "../api";
import { collectionWriteFamilies } from "../catalog";
import { defineCommand, messageAs, rootedRead } from "../client";
import { dropIds, KEPT_FOR_BACK_MS, loadOrdered, rowsById } from "../ordered-list";
import { manualOrderCommand } from "../manual-order";
import { editCachedRow } from "../row-edit";
import { isManual } from "@/lib/filters";

// Shape of the cache backing the item detail route at `["item", externalId, "itemRelatedCollection"]`.
// The route returns a subset of CollectionItem fields under `collection`.
type ItemRelatedCollectionRow = Pick<
  CollectionItem,
  | "id"
  | "orderId"
  | "status"
  | "count"
  | "releaseId"
  | "score"
  | "price"
  | "shop"
  | "orderDate"
  | "paymentDate"
  | "shippingDate"
  | "collectionDate"
  | "shippingMethod"
  | "tags"
  | "condition"
  | "notes"
>;
type ItemRelatedCollectionData = { readonly collection: readonly ItemRelatedCollectionRow[] };

const isItemRelatedCollection = (query: Query) =>
  query.queryKey[0] === "item" && query.queryKey[2] === "itemRelatedCollection";

export const COLLECTION_IDS_KEY = ["collection", "ids"] as const;
const rowKey = (id: string) => ["collection", "row", id] as const;

/** The filters and sort a list of Collection Items is read with. Manual Order is one list however it is asked for. */
export function collectionListInput({
  sort,
  order,
  ...filters
}: CollectionFilters): CollectionFilters {
  return isManual(sort) ? filters : { ...filters, sort, order };
}

/** What a Collection Item's row or tile says when it fails to load. */
export const COLLECTION_ROW_FAILED = "Couldn't load this item.";

export const collection = {
  /** The id of every match in order. The rows that come with it fill the first rows' own reads. */
  ids: rootedRead("collection", {
    key: (filters: CollectionFilters) => [...COLLECTION_IDS_KEY, filters] as const,
    load: (filters, context) =>
      loadOrdered(getCollectionIds(filters), context, ({ id }: CollectionItem) => rowKey(id)),
    keepPrevious: () => true,
    staleTime: 30_000,
    gcTime: KEPT_FOR_BACK_MS,
  }),
  /** One Collection Item of the list. Rows asked for together load in one request. */
  row: rootedRead<"collection", string, CollectionItem, ApiFailure>("collection", {
    key: rowKey,
    ...rowsById(getCollectionRows, ({ id }) => id, "Collection item not found"),
  }),
};

export const updateCollectionItemCommand = defineCommand({
  invalidates: collectionWriteFamilies,
  refetchBy: "settled",
  persist: ({ change }: { readonly change: CollectionItemChange }) => updateCollectionItem(change),
  optimistic: async (queryClient, { change }) => {
    const itemPages = { predicate: isItemRelatedCollection };
    const row = { queryKey: rowKey(change.id), exact: true };
    await Promise.all([
      queryClient.cancelQueries(itemPages),
      queryClient.cancelQueries(row),
      queryClient.cancelQueries({ queryKey: COLLECTION_IDS_KEY }),
    ]);
    const undoItemPages = editCachedRow<ItemRelatedCollectionData, ItemRelatedCollectionRow>(
      queryClient,
      itemPages,
      (page, edit) => ({
        ...page,
        collection: page.collection.map(edit),
      }),
      change,
    );
    const undoRow = editCachedRow<CollectionItem, CollectionItem>(
      queryClient,
      row,
      (item, edit) => edit(item),
      change,
    );
    return Result.ok(() => {
      undoRow();
      undoItemPages();
    });
  },
  successTitle: () => "Collection updated",
  failureToast: () => ({ title: "Failed to update collection item. Please try again." }),
});

export const COLLECTION_MOVES = "collection-moves";

export const moveCollectionItemsCommand = manualOrderCommand({
  queue: COLLECTION_MOVES,
  family: "collection",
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
  successTitle: () => "Collection item(s) deleted",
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
  failureToast: () => ({ title: "Failed to assign items to an order. Please try again." }),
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
  failureToast: () => ({ title: "Failed to assign items to a new order. Please try again." }),
});
