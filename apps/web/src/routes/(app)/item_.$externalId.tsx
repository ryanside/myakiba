import type { ReactNode } from "react";
import { createFileRoute, useParams, notFound } from "@tanstack/react-router";
import { BackLink } from "@/components/ui/back-link";
import { ItemCollection } from "@/components/item/item-collection";
import { ItemDetails } from "@/components/item/item-details";
import { ItemHero } from "@/components/item/item-hero";
import { ItemNotFound } from "@/components/item/item-not-found";
import { RecordTitle } from "@/components/record-title";
import { useCollectionMutations, useCollectionOrderMutations } from "@/hooks/use-collection";
import { preload, preloadPage, useRead, useResourceMutation } from "@/data/client";
import { useWaitingItemEdits } from "@/data/item-edits";
import { items, refreshItemCommand } from "@/data/resources/item";
import { itemListTargets, preloadItemLists } from "@/data/resources/lists";
import { InLists } from "@/components/lists/in-lists";
import { shownMessageOf } from "@/data/api";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/(app)/item_/$externalId")({
  parseParams: ({ externalId }) => {
    if (!/^\d+$/.test(externalId)) {
      throw notFound();
    }
    return { externalId: Number(externalId) };
  },
  stringifyParams: ({ externalId }) => ({ externalId: String(externalId) }),
  loader: ({ context: { queryClient }, cause, params }) =>
    preloadPage(cause, () => {
      const firstReads = [
        preload(queryClient, items.detail, params.externalId),
        preload(queryClient, items.relatedOrders, params.externalId),
        preload(queryClient, items.relatedCollection, params.externalId),
      ];
      // Not awaited: the Lists line is last on the page, so arriving late shifts nothing.
      void preloadItemLists(queryClient, params.externalId);
      return firstReads;
    }),
  component: RouteComponent,
});

function RouteComponent(): ReactNode {
  const { externalId } = useParams({ from: "/(app)/item_/$externalId" });

  const { data, isPending, isError, error: itemError } = useRead(items.detail, externalId);

  const isNotFound = data === null;

  const refresh = useResourceMutation(refreshItemCommand);

  const relatedOrders = useRead(items.relatedOrders, externalId, {
    enabled: data != null,
  });

  const { handleEditCollectionItem, handleDeleteCollectionItems, isDeletingCollectionItems } =
    useCollectionMutations();
  const withWaitingEdits = useWaitingItemEdits();
  const {
    handleAddCollectionItemsToOrder,
    handleAddCollectionItemsToNewOrder,
    isCollectionOrderPending,
  } = useCollectionOrderMutations();

  const {
    data: itemRelatedCollection,
    isPending: isPendingItemRelatedCollection,
    isError: isErrorItemRelatedCollection,
    error: errorItemRelatedCollection,
  } = useRead(items.relatedCollection, externalId, { enabled: data != null });

  if (isError && data === undefined) {
    return (
      <div className="flex flex-col items-center justify-center gap-y-4">
        <RecordTitle kind="Item" />
        <BackLink fallbackTo="/collection" text="Back" font="sans" className="self-start" />
        <div className="animate-data-in text-lg font-medium text-destructive">
          Error: {shownMessageOf(itemError)}
        </div>
      </div>
    );
  }

  if (isNotFound) {
    return (
      <>
        <RecordTitle kind="Item" />
        <ItemNotFound externalId={externalId} />
      </>
    );
  }

  const item = data?.item;
  const collectionItems = (itemRelatedCollection?.collection ?? []).map((row) =>
    withWaitingEdits(row),
  );
  const readOrders = relatedOrders.data?.orders ?? [];
  // After a failed read, a copy whose Order was not read before still links to it.
  const ordersList = relatedOrders.isError
    ? [
        ...readOrders,
        ...collectionItems.flatMap(({ orderId }) =>
          orderId ? [{ id: orderId, title: "View Order" }] : [],
        ),
      ]
    : readOrders;

  return (
    <div className="flex flex-col gap-6 mx-auto max-w-352" aria-busy={isPending} aria-live="polite">
      <RecordTitle kind="Item" title={item?.title} />
      {isPending ? <span className="sr-only">Loading item details</span> : null}
      <BackLink fallbackTo="/collection" text="Back" font="sans" className="self-start" />

      <ItemHero
        item={item}
        isLoading={isPending}
        externalId={externalId}
        isRefreshPending={refresh.isPending}
        onRequestRefresh={() => refresh.run(externalId)}
        isWishlisted={data?.isWishlisted ?? false}
      />

      {/* On a phone this sits under the title, which may take several lines once it loads. */}
      <div className={cn("grid grid-cols-1 lg:grid-cols-5", !item && "max-sm:invisible")}>
        <ItemDetails item={item} isLoading={isPending} />
        <ItemCollection
          item={item}
          externalId={externalId}
          collectionItems={collectionItems}
          ordersList={ordersList}
          isPending={isPending || isPendingItemRelatedCollection}
          isError={isErrorItemRelatedCollection && itemRelatedCollection === undefined}
          error={errorItemRelatedCollection}
          onEditCollectionItem={handleEditCollectionItem}
          onDeleteCollectionItems={handleDeleteCollectionItems}
          onMoveToExistingOrder={handleAddCollectionItemsToOrder}
          onMoveToNewOrder={handleAddCollectionItemsToNewOrder}
          isCollectionOrderPending={isCollectionOrderPending}
          isDeletingCollectionItems={isDeletingCollectionItems}
        />
      </div>

      <InLists
        targets={item && itemRelatedCollection ? itemListTargets(item.id, collectionItems) : []}
      />
    </div>
  );
}
