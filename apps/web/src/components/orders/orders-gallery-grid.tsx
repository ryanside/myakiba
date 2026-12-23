import { PackageIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Skeleton } from "@/components/ui/skeleton";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import {
  GALLERY_DROP,
  MediaGalleryLink,
  MediaGallerySkeleton,
  MediaGalleryTile,
} from "@/components/media-tile";
import { OrderControls } from "@/components/orders/order-controls";
import { useOrderPending } from "@/components/orders/order-pending-context";
import { cn } from "@/lib/utils";
import type { Order } from "@myakiba/contracts/orders/types";
import type { RowSelectionState } from "@tanstack/react-table";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import type { OrderTileHandlers } from "@/components/orders/orders-card-grid";
import { ORDER_ROW_FAILED, orders, useWaitingEdits } from "@/data/resources/orders";
import { MasonryTiles, OrderedTiles } from "@/components/ordered-tiles";
import type { RowHeights } from "@/hooks/use-window-rows";

const TILE_GAP = { x: 8, y: 8 } as const;
const SQUARE_SKELETON = <MediaGallerySkeleton />;
const MASONRY_SKELETON = <Skeleton className="size-full rounded-lg" />;

/** Every matching Order as a tile. Only the tiles near the window mount. */
export function OrdersGalleryGrid({
  ids,
  heights,
  tileSize,
  galleryLayout,
  rowSelection,
  isLoading,
  ...handlers
}: OrderTileHandlers & {
  readonly ids: readonly string[];
  readonly heights: RowHeights;
  readonly tileSize: number;
  readonly galleryLayout: GalleryLayout;
  readonly rowSelection: RowSelectionState;
  readonly isLoading: boolean;
}): React.JSX.Element {
  const withWaitingEdits = useWaitingEdits();
  if (isLoading) {
    return galleryLayout === "masonry" ? (
      <div
        className="columns-(--col-width) gap-2"
        style={{ "--col-width": `${tileSize}px` } as React.CSSProperties}
      >
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton
            key={i}
            className="mb-2 w-full break-inside-avoid rounded-lg"
            style={{ height: `${140 + (i % 3) * 50}px` }}
          />
        ))}
      </div>
    ) : (
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tileSize}px, 1fr))` }}
      >
        {Array.from({ length: 12 }).map((_, i) => (
          <MediaGallerySkeleton key={i} />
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

  const masonry = galleryLayout === "masonry";
  const Tiles = masonry ? MasonryTiles : OrderedTiles;
  return (
    <Tiles
      ids={ids}
      read={orders.row}
      showRow={withWaitingEdits}
      heights={heights}
      tileWidth={tileSize}
      gap={TILE_GAP}
      estimateTileHeight={(width) => width}
      renderTile={(order, animated) => (
        <OrderGalleryTile
          order={order}
          animated={animated}
          tileSize={tileSize}
          galleryLayout={galleryLayout}
          selected={rowSelection[order.orderId] === true}
          {...handlers}
        />
      )}
      dropLines={GALLERY_DROP}
      skeleton={masonry ? MASONRY_SKELETON : SQUARE_SKELETON}
      failure={ORDER_ROW_FAILED}
    />
  );
}

function OrderGalleryTile({
  order,
  animated = true,
  tileSize,
  galleryLayout,
  selected,
  onToggleSelection,
  onEditOrder,
  onDeleteOrders,
  currency,
}: OrderTileHandlers & {
  readonly order: Order;
  readonly animated?: boolean;
  readonly tileSize: number;
  readonly galleryLayout: GalleryLayout;
  readonly selected: boolean;
}): React.JSX.Element {
  const { isOrderPending } = useOrderPending();
  const imageCount = order.images.length;

  return (
    <MediaGalleryTile selected={selected} className={cn(animated && "animate-data-in")}>
      <OrderControls
        order={order}
        itemSize={tileSize}
        variant="media"
        isPending={isOrderPending(order.orderId)}
        isSelected={selected}
        onEditOrder={onEditOrder}
        onDeleteOrders={onDeleteOrders}
        onToggleSelection={() => onToggleSelection(order.orderId)}
        currency={currency}
      />

      {imageCount > 4 ? (
        <div className="absolute right-(--inset) bottom-(--inset) z-20 rounded-inner [--inset:--spacing(1.5)] bg-black/50 px-1.5 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm">
          +{imageCount - 4}
        </div>
      ) : null}

      <MediaGalleryLink
        destination={{ kind: "order", id: order.orderId }}
        title={order.title}
        imageClassName={cn(galleryLayout === "masonry" && "aspect-auto")}
      >
        <ImageThumbnail
          images={order.images}
          title={order.title}
          fallbackIcon={
            <HugeiconsIcon icon={PackageIcon} className="size-10 text-muted-foreground/40" />
          }
          className={galleryLayout === "masonry" ? "size-full" : "absolute inset-0"}
          layout={galleryLayout === "masonry" ? "masonry" : "fixed"}
          decorative
          // A masonry tile mounts just before it is needed, and a late picture moves the tiles below.
          loading={galleryLayout === "masonry" ? "eager" : "lazy"}
        />
      </MediaGalleryLink>
    </MediaGalleryTile>
  );
}
