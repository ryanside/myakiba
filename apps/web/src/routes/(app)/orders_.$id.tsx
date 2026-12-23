import type { ReactNode } from "react";
import { useCallback, useMemo, useState } from "react";
import { createFileRoute, useNavigate, useParams } from "@tanstack/react-router";
import { BackLink } from "@/components/ui/back-link";
import { InlineNotesCell } from "@/components/cells/inline-notes-cell";
import { AlsoUpdateItems } from "@/components/orders/also-update-items";
import { OrderDetailItems } from "@/components/orders/order-detail-items";
import { OrderHero } from "@/components/orders/order-hero";
import { OrderItemsActionBar } from "@/components/orders/order-items-action-bar";
import { OrderPendingContext } from "@/components/orders/order-pending-context";
import { OrderSummary } from "@/components/orders/order-summary";
import { RecordTitle } from "@/components/record-title";
import { Skeleton } from "@/components/ui/skeleton";
import { preload, preloadPage, useRead } from "@/data/client";
import { lists, orderListTargets } from "@/data/resources/lists";
import { orderItemIdsInput, orders, useWaitingEdits } from "@/data/resources/orders";
import { InLists } from "@/components/lists/in-lists";
import { useOrdersMutations } from "@/hooks/use-orders";
import { withoutOrderItems } from "@/hooks/use-selection";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { ORDER_LOAD_FAILED } from "@/queries/orders";
import { formatTimestampForDisplay } from "@/lib/date-display";
import { cascadeToItems } from "@/lib/order-cascade";
import type { EditOrderField } from "@/lib/orders";
import type { Saving } from "@/data/client";
import { shownMessageOf } from "@/data/api";

export const Route = createFileRoute("/(app)/orders_/$id")({
  loader: ({ context: { queryClient }, cause, params }) =>
    preloadPage(cause, () => [
      preload(queryClient, orders.detail, params.id),
      preload(queryClient, orders.itemIds, orderItemIdsInput(params.id)),
      preload(queryClient, lists.holding, orderListTargets(params.id)),
    ]),
  component: RouteComponent,
  remountDeps: ({ params }) => params.id,
});

function RouteComponent(): ReactNode {
  const { currency, locale, dateFormat } = useUserPreferences();
  const { id } = useParams({ from: "/(app)/orders_/$id" });
  const navigate = useNavigate();
  const [selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId] = useState(
    new Map<string, string>(),
  );

  const [alsoUpdateItems, setAlsoUpdateItems] = useState(true);

  const {
    handleEditOrder,
    handleSetOrderPaid,
    handleDeleteOrders,
    handleEditItem,
    handleDeleteItem,
    handleDeleteItems,
    handleMoveItem,
    handleArrangeItems,
    handleSplit,
    handleFillItems,
    isOrderPending,
    isCollectionItemPending,
    isDeletingOrders,
    isDeletingItems,
    isMovingItems,
    isSplitting,
    isFillingItems,
  } = useOrdersMutations();

  const pendingContextValue = useMemo(
    () => ({ isOrderPending, isCollectionItemPending }),
    [isOrderPending, isCollectionItemPending],
  );

  const { data: cached, isPending, isError, error: orderError } = useRead(orders.detail, id);
  const withWaitingEdits = useWaitingEdits();
  const order = cached && withWaitingEdits(cached);

  const handleEditField: EditOrderField = (field, value) =>
    handleEditOrder(
      { orderId: id, [field]: value },
      alsoUpdateItems ? cascadeToItems([field]) : [],
    );

  const handleDeleteOrder = useCallback(
    async (orderId: string): Saving => {
      const deleted = await handleDeleteOrders(new Set([orderId]));
      if (deleted.isOk()) await navigate({ to: "/orders" });
      return deleted;
    },
    [handleDeleteOrders, navigate],
  );
  const deleteItems = useCallback(
    async (collectionIds: ReadonlySet<string>): Saving => {
      const deleted = await handleDeleteItems(collectionIds);
      if (deleted.isOk()) {
        setSelectedOrderIdByCollectionId((current) =>
          withoutOrderItems(current, (collectionId) => collectionIds.has(collectionId)),
        );
      }
      return deleted;
    },
    [handleDeleteItems],
  );
  const deleteItem = useCallback(
    async (orderId: string, itemId: string): Saving => {
      const deleted = await handleDeleteItem(orderId, itemId);
      if (deleted.isOk()) {
        setSelectedOrderIdByCollectionId((current) =>
          withoutOrderItems(current, (collectionId) => collectionId === itemId),
        );
      }
      return deleted;
    },
    [handleDeleteItem],
  );

  const selectedItems = {
    collectionIds: new Set(selectedOrderIdByCollectionId.keys()),
    orderIds: new Set(selectedOrderIdByCollectionId.values()),
  };

  // A failed refetch keeps the Order and any open editor on screen, unless the Order is gone.
  if (isError && (!order || ApiNotFound.is(orderError))) {
    return (
      <div className="flex flex-col gap-3">
        <RecordTitle kind="Order" />
        <BackLink fallbackTo="/orders" text="Back" font="sans" className="self-start" />
        <div className="animate-data-in text-lg font-medium text-destructive">
          {shownMessageOf(orderError, ORDER_LOAD_FAILED)}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8 min-h-full mx-auto max-w-352" aria-busy={isPending}>
      <RecordTitle kind="Order" title={order?.title} />
      <span role="status" className="sr-only">
        {isPending ? "Loading order details" : ""}
      </span>
      <BackLink fallbackTo="/orders" text="Back" font="sans" className="self-start" />

      <OrderHero
        order={order}
        isLoading={isPending}
        currency={currency}
        dateFormat={dateFormat}
        onEditField={handleEditField}
        onEditOrder={handleEditOrder}
        onDeleteOrder={handleDeleteOrder}
      />

      {order && order.itemCount > 0 ? (
        <AlsoUpdateItems checked={alsoUpdateItems} onCheckedChange={setAlsoUpdateItems} />
      ) : null}

      <OrderSummary
        order={order}
        isLoading={isPending}
        currency={currency}
        locale={locale}
        dateFormat={dateFormat}
        onEditField={handleEditField}
        onSetPaid={(paid) => handleSetOrderPaid(id, paid)}
      />

      {order ? (
        <div className="animate-data-in flex flex-col gap-4">
          <section className="flex max-w-prose flex-col gap-1.5">
            <h2 className="text-base font-medium text-foreground">Notes</h2>
            <InlineNotesCell
              value={order.notes}
              onSubmit={(notes) => handleEditField("notes", notes)}
            />
          </section>
          <InLists targets={orderListTargets(id)} />
        </div>
      ) : null}

      <OrderPendingContext value={pendingContextValue}>
        <OrderDetailItems
          orderId={id}
          order={order}
          selectedOrderIdByCollectionId={selectedOrderIdByCollectionId}
          setSelectedOrderIdByCollectionId={setSelectedOrderIdByCollectionId}
          onEditItem={handleEditItem}
          onArrangeItems={handleArrangeItems}
          onDeleteItem={deleteItem}
        />
      </OrderPendingContext>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2 text-xs text-muted-foreground">
        {isPending ? (
          <>
            <span className="flex items-center gap-1">
              Created <Skeleton className="h-3 w-24" />
            </span>
            <span className="flex items-center gap-1">
              Updated <Skeleton className="h-3 w-24" />
            </span>
          </>
        ) : null}
        {!isPending && order ? (
          <>
            <span>
              Created{" "}
              <span className="animate-data-in inline-block">
                {formatTimestampForDisplay(order.createdAt, dateFormat)}
              </span>
            </span>
            <span>
              Updated{" "}
              <span className="animate-data-in inline-block">
                {formatTimestampForDisplay(order.updatedAt, dateFormat)}
              </span>
            </span>
          </>
        ) : null}
      </div>

      <OrderItemsActionBar
        selectedItems={selectedItems}
        currency={currency}
        isMovingItems={isMovingItems}
        isSplitting={isSplitting}
        isDeletingItems={isDeletingItems}
        isDeletingOrders={isDeletingOrders}
        isFillingItems={isFillingItems}
        onClearSelection={() => setSelectedOrderIdByCollectionId(new Map())}
        onMoveItem={handleMoveItem}
        onMoveToNew={handleSplit}
        onDeleteItems={deleteItems}
        onFillItems={handleFillItems}
      />
    </div>
  );
}
