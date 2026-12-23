import { HugeiconsIcon } from "@hugeicons/react";
import { PackageIcon } from "@hugeicons/core-free-icons";
import type { MoveToEnd } from "@/components/arranged-rows";
import { OrderControls } from "@/components/orders/order-controls";
import { useOrderPending } from "@/components/orders/order-pending-context";
import {
  MediaCard,
  MediaCardBody,
  MediaCardImage,
  MediaCardSkeleton,
  MediaCardTitle,
  CARD_DROP,
  CARD_GRID_GAP_CLASS_NAME,
} from "@/components/media-tile";
import { ThemedBadge } from "@/components/reui/badge";
import { getStatusVariant } from "@/lib/orders";
import { PaymentBadge } from "@/components/orders/payment";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { cn } from "@/lib/utils";
import type { Order } from "@myakiba/contracts/orders/types";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import type { RowSelectionState } from "@tanstack/react-table";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";
import { ORDER_ROW_FAILED, orders, useWaitingEdits } from "@/data/resources/orders";
import { OrderedTiles } from "@/components/ordered-tiles";
import type { RowHeights } from "@/hooks/use-window-rows";

export type OrderTileHandlers = {
  readonly onToggleSelection: (orderId: string) => void;
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  /** Given while the Orders can be dragged. */
  readonly onMoveToEnd?: MoveToEnd | undefined;
  readonly currency: Currency;
};

const CARD_GAP = { x: 20, y: 32 } as const;
const CARD_TEXT_HEIGHT = 112;
const CARD_SKELETON = <MediaCardSkeleton imageClassName="aspect-8/5" />;

/** Every matching Order as a card. Only the cards near the window mount. */
export function OrdersCardGrid({
  ids,
  heights,
  cardWidth,
  rowSelection,
  locale,
  isLoading,
  ...handlers
}: OrderTileHandlers & {
  readonly ids: readonly string[];
  readonly heights: RowHeights;
  readonly cardWidth: number;
  readonly rowSelection: RowSelectionState;
  readonly locale: string;
  readonly isLoading: boolean;
}): React.JSX.Element {
  const withWaitingEdits = useWaitingEdits();
  if (isLoading) {
    return (
      <div
        className={cn("grid", CARD_GRID_GAP_CLASS_NAME)}
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))` }}
        aria-hidden="true"
      >
        {Array.from({ length: 8 }).map((_, i) => (
          <MediaCardSkeleton key={i} imageClassName="aspect-8/5" />
        ))}
      </div>
    );
  }

  if (ids.length === 0) {
    return (
      <p className="flex h-64 items-center justify-center text-lg text-muted-foreground">
        No orders found.
      </p>
    );
  }

  return (
    <OrderedTiles
      ids={ids}
      read={orders.row}
      showRow={withWaitingEdits}
      heights={heights}
      tileWidth={cardWidth}
      gap={CARD_GAP}
      arrangement="lines"
      estimateTileHeight={(width) => (width * 5) / 8 + CARD_TEXT_HEIGHT}
      renderTile={(order, animated) => (
        <OrderCard
          order={order}
          animated={animated}
          cardWidth={cardWidth}
          selected={rowSelection[order.orderId] === true}
          locale={locale}
          {...handlers}
        />
      )}
      dropLine={CARD_DROP}
      skeleton={CARD_SKELETON}
      failure={ORDER_ROW_FAILED}
    />
  );
}

function OrderCard({
  order,
  animated = true,
  cardWidth,
  selected,
  onToggleSelection,
  onEditOrder,
  onDeleteOrders,
  onMoveToEnd,
  currency,
  locale,
}: OrderTileHandlers & {
  readonly order: Order;
  readonly animated?: boolean;
  readonly cardWidth: number;
  readonly selected: boolean;
  readonly locale: string;
}): React.JSX.Element {
  const { isOrderPending } = useOrderPending();
  const isCompact = cardWidth < 180;
  const displayImages = order.images.slice(0, 4);
  const destination = { kind: "order", id: order.orderId } as const;

  return (
    <MediaCard selected={selected} className={cn(animated && "animate-data-in")}>
      <OrderControls
        order={order}
        itemSize={cardWidth}
        variant="card"
        isPending={isOrderPending(order.orderId)}
        isSelected={selected}
        onEditOrder={onEditOrder}
        onDeleteOrders={onDeleteOrders}
        onToggleSelection={() => onToggleSelection(order.orderId)}
        onMoveToEnd={onMoveToEnd}
        currency={currency}
      />

      <MediaCardImage destination={destination} title={order.title} className="aspect-8/5">
        {(() => {
          if (displayImages.length === 0) {
            return (
              <div className="flex size-full items-center justify-center">
                <HugeiconsIcon icon={PackageIcon} className="size-10 text-muted-foreground/40" />
              </div>
            );
          }
          if (displayImages.length === 1) {
            return (
              <img
                src={displayImages[0]}
                alt={order.title}
                className="size-full object-cover object-top"
                loading="lazy"
              />
            );
          }
          return (
            <div
              className={cn(
                "grid size-full gap-px",
                displayImages.length === 2 && "grid-cols-2",
                displayImages.length === 3 && "grid-cols-3",
                displayImages.length >= 4 && "grid-cols-2 grid-rows-2",
              )}
            >
              {displayImages.map((src, idx) => (
                <img
                  key={`${src}-${idx}`}
                  src={src}
                  alt={`${order.title} item ${idx + 1}`}
                  className="size-full object-cover object-top"
                  loading="lazy"
                />
              ))}
            </div>
          );
        })()}
      </MediaCardImage>

      <MediaCardBody>
        <span className="flex min-w-0 items-center justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1">
            <ThemedBadge variant={getStatusVariant(order.status)} size={isCompact ? "xs" : "sm"}>
              {order.status}
            </ThemedBadge>
            <PaymentBadge paid={order.paid} size={isCompact ? "xs" : "sm"} />
          </span>
          <span className="shrink-0 text-xs leading-4 text-muted-foreground tabular-nums">
            {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
          </span>
        </span>
        <MediaCardTitle as="h3" title={order.title} destination={destination} />
        <p
          className="truncate text-xs leading-4 text-muted-foreground"
          title={order.shop || undefined}
        >
          {order.shop || "—"}
        </p>
        <span className="mt-auto flex min-w-0 items-baseline justify-between gap-2 pt-1">
          <span className="shrink-0 text-sm leading-5 font-medium tabular-nums">
            {formatCurrencyFromMinorUnits(order.total, currency, locale)}
          </span>
          {order.shippingMethod !== "n/a" && !isCompact ? (
            <span className="min-w-0 truncate text-xs leading-4 text-muted-foreground">
              {order.shippingMethod}
            </span>
          ) : null}
        </span>
      </MediaCardBody>
    </MediaCard>
  );
}
