import { PackageIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { Skeleton } from "@/components/ui/skeleton";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { MediaGalleryLink, MediaGallerySkeleton, MediaGalleryTile } from "@/components/media-tile";
import { OrderControls } from "@/components/orders/order-controls";
import { useOrderPending } from "@/components/orders/order-pending-context";
import { cn } from "@/lib/utils";
import type { Order } from "@myakiba/contracts/orders/types";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import type { RowSelectionState } from "@tanstack/react-table";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";

interface OrdersGalleryGridProps {
  readonly orders: readonly Order[];
  readonly tileSize: number;
  readonly galleryLayout: GalleryLayout;
  readonly rowSelection: RowSelectionState;
  readonly onRowSelectionChange: (
    updater: RowSelectionState | ((prev: RowSelectionState) => RowSelectionState),
  ) => void;
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  readonly currency: Currency;
  readonly isLoading: boolean;
}

export function OrdersGalleryGrid({
  orders,
  tileSize,
  galleryLayout,
  rowSelection,
  onRowSelectionChange,
  onEditOrder,
  onDeleteOrders,
  currency,
  isLoading,
}: OrdersGalleryGridProps): React.JSX.Element {
  const { isOrderPending } = useOrderPending();
  const toggleSelection = (id: string): void => {
    onRowSelectionChange((prev: RowSelectionState) => {
      if (prev[id]) {
        const { [id]: _removed, ...next } = prev;
        return next;
      }
      return { ...prev, [id]: true };
    });
  };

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

  if (orders.length === 0) {
    return (
      <p className="flex h-64 items-center justify-center text-lg text-muted-foreground">
        No orders found.
      </p>
    );
  }

  const tiles = orders.map((order) => {
    const isSelected = !!rowSelection[order.orderId];
    const isPending = isOrderPending(order.orderId);
    const imageCount = order.images.length;

    return (
      <MediaGalleryTile
        key={order.orderId}
        selected={isSelected}
        className={cn("animate-data-in", galleryLayout === "masonry" && "mb-2 break-inside-avoid")}
      >
        <OrderControls
          order={order}
          itemSize={tileSize}
          variant="media"
          isPending={isPending}
          isSelected={isSelected}
          onEditOrder={onEditOrder}
          onDeleteOrders={onDeleteOrders}
          onToggleSelection={() => toggleSelection(order.orderId)}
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
            className="size-full"
            layout={galleryLayout === "masonry" ? "masonry" : "fixed"}
            decorative
            loading="lazy"
          />
        </MediaGalleryLink>
      </MediaGalleryTile>
    );
  });

  if (galleryLayout === "masonry") {
    return (
      <div
        className="columns-(--col-width) gap-2"
        style={{ "--col-width": `${tileSize}px` } as React.CSSProperties}
      >
        {tiles}
      </div>
    );
  }

  return (
    <div
      className="grid gap-2"
      style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tileSize}px, 1fr))` }}
    >
      {tiles}
    </div>
  );
}
