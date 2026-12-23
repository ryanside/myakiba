import { HugeiconsIcon } from "@hugeicons/react";
import { PackageIcon } from "@hugeicons/core-free-icons";
import { CollectionItemControls } from "@/components/collection/collection-item-controls";
import { useCollectionPending } from "@/components/collection/collection-pending-context";
import {
  GALLERY_DROP,
  MediaGalleryLink,
  MediaGallerySkeleton,
  MediaGalleryTile,
  TILE_PICTURE_CLASS_NAME,
} from "@/components/media-tile";
import { UNLOADED_PICTURE_CLASS_NAME } from "@/components/ui/image-thumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { RowSelectionState } from "@tanstack/react-table";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import type { CollectionTileHandlers } from "@/components/collection/collection-card-grid";
import { useWaitingItemEdits } from "@/data/item-edits";
import { COLLECTION_ROW_FAILED, collection } from "@/data/resources/collection";
import { MasonryTiles, OrderedTiles } from "@/components/ordered-tiles";
import type { RowHeights } from "@/hooks/use-window-rows";

const TILE_GAP = { x: 8, y: 8 } as const;
const SQUARE_SKELETON = <MediaGallerySkeleton />;
const MASONRY_SKELETON = <Skeleton className="size-full rounded-lg" />;

/** Every matching Collection Item as a tile. Only the tiles near the window mount. */
export function CollectionGalleryGrid({
  ids,
  heights,
  tileSize,
  galleryLayout,
  rowSelection,
  isLoading,
  ...handlers
}: CollectionTileHandlers & {
  readonly ids: readonly string[];
  readonly heights: RowHeights;
  readonly tileSize: number;
  readonly galleryLayout: GalleryLayout;
  readonly rowSelection: RowSelectionState;
  readonly isLoading: boolean;
}): React.JSX.Element {
  const withWaitingEdits = useWaitingItemEdits();
  if (isLoading) {
    return galleryLayout === "masonry" ? (
      <div
        className="columns-(--col-width) gap-2"
        style={{ "--col-width": `${tileSize}px` } as React.CSSProperties}
      >
        {Array.from({ length: 16 }).map((_, i) => (
          <Skeleton
            key={i}
            className="mb-2 w-full break-inside-avoid rounded-lg"
            style={{ height: `${120 + (i % 4) * 40}px` }}
          />
        ))}
      </div>
    ) : (
      <div
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${tileSize}px, 1fr))` }}
      >
        {Array.from({ length: 16 }).map((_, i) => (
          <MediaGallerySkeleton key={i} />
        ))}
      </div>
    );
  }

  if (ids.length === 0) {
    return (
      <p className="flex h-64 items-center justify-center text-lg text-muted-foreground">
        No items found.
      </p>
    );
  }

  const masonry = galleryLayout === "masonry";
  const Tiles = masonry ? MasonryTiles : OrderedTiles;
  return (
    <Tiles
      ids={ids}
      read={collection.row}
      showRow={withWaitingEdits}
      heights={heights}
      tileWidth={tileSize}
      gap={TILE_GAP}
      estimateTileHeight={(width) => (masonry ? (width * 4) / 3 : width)}
      renderTile={(item, animated) => (
        <CollectionGalleryTile
          item={item}
          animated={animated}
          tileSize={tileSize}
          galleryLayout={galleryLayout}
          selected={rowSelection[item.id] === true}
          {...handlers}
        />
      )}
      dropLines={GALLERY_DROP}
      skeleton={masonry ? MASONRY_SKELETON : SQUARE_SKELETON}
      failure={COLLECTION_ROW_FAILED}
    />
  );
}

function CollectionGalleryTile({
  item,
  animated,
  tileSize,
  galleryLayout,
  selected,
  onToggleSelection,
  onEditCollectionItem,
  onDeleteCollectionItems,
  onAddCollectionItemsToOrder,
  onAddCollectionItemsToNewOrder,
  currency,
  dateFormat,
}: CollectionTileHandlers & {
  readonly item: CollectionItem;
  readonly animated: boolean;
  readonly tileSize: number;
  readonly galleryLayout: GalleryLayout;
  readonly selected: boolean;
}): React.JSX.Element {
  const { isItemPending } = useCollectionPending();

  return (
    <MediaGalleryTile selected={selected} className={cn(animated && "animate-data-in")}>
      <CollectionItemControls
        item={item}
        itemSize={tileSize}
        variant="media"
        isPending={isItemPending(item.id)}
        isSelected={selected}
        onEditCollectionItem={onEditCollectionItem}
        onDeleteCollectionItems={onDeleteCollectionItems}
        onAddCollectionItemsToOrder={onAddCollectionItemsToOrder}
        onAddCollectionItemsToNewOrder={onAddCollectionItemsToNewOrder}
        onToggleSelection={() => onToggleSelection(item.id)}
        currency={currency}
        dateFormat={dateFormat}
      />

      <MediaGalleryLink
        destination={{ kind: "item", id: item.itemId, externalId: item.itemExternalId }}
        title={item.itemTitle}
        imageClassName={cn(galleryLayout === "masonry" && "aspect-auto")}
      >
        {item.itemImage ? (
          <img
            src={item.itemImage}
            alt=""
            className={
              galleryLayout === "masonry"
                ? cn("w-full", UNLOADED_PICTURE_CLASS_NAME)
                : TILE_PICTURE_CLASS_NAME
            }
            // A masonry tile mounts just before it is needed, and a late picture moves the tiles below.
            loading={galleryLayout === "masonry" ? "eager" : "lazy"}
          />
        ) : (
          <div
            className={cn(
              "flex size-full items-center justify-center",
              galleryLayout === "masonry" && "aspect-3/4",
            )}
          >
            <HugeiconsIcon icon={PackageIcon} className="size-8 text-muted-foreground/40" />
          </div>
        )}
      </MediaGalleryLink>
    </MediaGalleryTile>
  );
}
