import type { ReactNode } from "react";
import { useMemo, useState } from "react";
import { createFileRoute, useParams } from "@tanstack/react-router";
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
import { useWaitingEdits } from "@/data/order-edits";
import { orderItemIdsInput, orders } from "@/data/resources/orders";
import { InLists } from "@/components/lists/in-lists";
import { useLeaveDeleted } from "@/hooks/use-leave-deleted";
import { useOrdersMutations } from "@/hooks/use-orders";
import { useOrderItemSelection } from "@/hooks/use-selection";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { ORDER_LOAD_FAILED } from "@/queries/orders";
import { formatTimestampForDisplay } from "@/lib/date-display";
import { cascadeToItems } from "@/lib/order-cascade";
import type { EditOrderField } from "@/lib/orders";
import { shownMessageOf } from "@/data/api";
import { cn } from "@/lib/utils";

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
  } = useOrdersMutations({ onOrdersDeleted: useLeaveDeleted("/orders") });
  const {
    selectedOrderIdByCollectionId,
    setSelectedOrderIdByCollectionId,
    selectedItems,
    deleteItem,
    deleteItems,
  } = useOrderItemSelection({ handleDeleteItem, handleDeleteItems });

  const pendingContextValue = useMemo(
    () => ({ isOrderPending, isCollectionItemPending }),
    [isOrderPending, isCollectionItemPending],
  );

  const { data: cached, isPending, isError, error: orderError } = useRead(orders.detail, id);
  const { isLoading: isLoadingLists } = useRead(lists.holding, orderListTargets(id));
  const withWaitingEdits = useWaitingEdits();
  const order = cached && withWaitingEdits(cached);

  const handleEditField: EditOrderField = (field, value) =>
    handleEditOrder(
      { orderId: id, [field]: value },
      alsoUpdateItems ? cascadeToItems([field]) : [],
    );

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
        currency={currency}
        dateFormat={dateFormat}
        onEditField={handleEditField}
        onEditOrder={handleEditOrder}
        isDeleting={isDeletingOrders}
        onDeleteOrder={(orderId) => handleDeleteOrders(new Set([orderId]))}
      />

      {/* In a narrow window the title and the line under it wrap, so the rest waits for them. */}
      <div className={cn("flex flex-col gap-8", !order && "max-lg:invisible")}>
        <div className="min-h-4.25">
          {order?.itemCount === 0 ? null : (
            <AlsoUpdateItems
              checked={alsoUpdateItems}
              onCheckedChange={setAlsoUpdateItems}
              disabled={!order}
            />
          )}
        </div>

        <OrderSummary
          order={order}
          currency={currency}
          locale={locale}
          dateFormat={dateFormat}
          onEditField={handleEditField}
          onSetPaid={(paid) => handleSetOrderPaid(id, paid)}
        />

        <div className="flex flex-col gap-4">
          <section className="flex max-w-prose flex-col gap-1.5">
            <h2 className="text-base font-medium text-foreground">Notes</h2>
            {order ? (
              <div className="animate-data-in">
                <InlineNotesCell
                  value={order.notes}
                  onSubmit={(notes) => handleEditField("notes", notes)}
                />
              </div>
            ) : (
              <div className="flex h-8.75 items-center">
                <Skeleton className="h-4 w-40" />
              </div>
            )}
          </section>
          {/* Keeps a line whether or not a List holds the Order, so the items stay put. */}
          <div className="min-h-4">{order ? <InLists targets={orderListTargets(id)} /> : null}</div>
        </div>
      </div>

      <OrderPendingContext value={pendingContextValue}>
        {/* This follows the notes and the Lists, whose length nobody knows until they load. */}
        <div className={cn((!order || isLoadingLists) && "invisible")}>
          <OrderDetailItems
            orderId={id}
            order={order}
            selectedOrderIdByCollectionId={selectedOrderIdByCollectionId}
            setSelectedOrderIdByCollectionId={setSelectedOrderIdByCollectionId}
            onEditItem={handleEditItem}
            onArrangeItems={handleArrangeItems}
            onDeleteItem={deleteItem}
          />
        </div>
      </OrderPendingContext>

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-2 text-xs text-muted-foreground">
        {order ? (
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
