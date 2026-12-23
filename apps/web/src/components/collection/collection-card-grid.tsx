import { HugeiconsIcon } from "@hugeicons/react";
import { PackageIcon } from "@hugeicons/core-free-icons";
import { CollectionItemControls } from "@/components/collection/collection-item-controls";
import { useCollectionPending } from "@/components/collection/collection-pending-context";
import {
  CategoryLabel,
  MediaCard,
  MediaCardBody,
  MediaCardImage,
  MediaCardSkeleton,
  MediaCardTitle,
  CARD_DROP,
  CARD_GRID_GAP_CLASS_NAME,
} from "@/components/media-tile";
import { cn } from "@/lib/utils";
import { isNoPrice } from "@/lib/money-input";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { NO_SCALE } from "@myakiba/contracts/shared/scale";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import type { RowSelectionState } from "@tanstack/react-table";
import type { Saving } from "@/data/client";
import { COLLECTION_ROW_FAILED, collection } from "@/data/resources/collection";
import { OrderedTiles } from "@/components/ordered-tiles";
import type { RowHeights } from "@/hooks/use-window-rows";

export type CollectionTileHandlers = {
  readonly onToggleSelection: (id: string) => void;
  readonly onEditCollectionItem: (change: CollectionItemChange) => Saving;
  readonly onDeleteCollectionItems: (collectionIds: ReadonlySet<string>) => Saving;
  readonly onAddCollectionItemsToOrder: (
    targetOrderId: string,
    collectionIds: ReadonlySet<string>,
    orderIds?: ReadonlySet<string>,
  ) => Saving;
  readonly onAddCollectionItemsToNewOrder: (
    values: NewOrder,
    collectionIds: ReadonlySet<string>,
  ) => Saving;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
};

/**
 * Fills its box from outside the layout. As a percentage height inside the app's nested flex boxes,
 * each new line of pictures took WebKit 50 ms to lay out.
 */
export const TILE_PICTURE_CLASS_NAME = "absolute inset-0 size-full object-cover object-top";

const CARD_GAP = { x: 20, y: 32 } as const;
const CARD_TEXT_HEIGHT = 110;
const CARD_SKELETON = <MediaCardSkeleton imageClassName="aspect-4/5" />;

/** Every matching Collection Item as a card. Only the cards near the window mount. */
export function CollectionCardGrid({
  ids,
  heights,
  cardWidth,
  rowSelection,
  locale,
  isLoading,
  ...handlers
}: CollectionTileHandlers & {
  readonly ids: readonly string[];
  readonly heights: RowHeights;
  readonly cardWidth: number;
  readonly rowSelection: RowSelectionState;
  readonly locale: string;
  readonly isLoading: boolean;
}): React.JSX.Element {
  if (isLoading) {
    return (
      <div
        className={cn("grid", CARD_GRID_GAP_CLASS_NAME)}
        style={{ gridTemplateColumns: `repeat(auto-fill, minmax(${cardWidth}px, 1fr))` }}
        aria-hidden="true"
      >
        {Array.from({ length: 12 }).map((_, i) => (
          <MediaCardSkeleton key={i} imageClassName="aspect-4/5" />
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

  return (
    <OrderedTiles
      ids={ids}
      read={collection.row}
      heights={heights}
      tileWidth={cardWidth}
      gap={CARD_GAP}
      arrangement="lines"
      estimateTileHeight={(width) => (width * 5) / 4 + CARD_TEXT_HEIGHT}
      renderTile={(item, animated) => (
        <CollectionCard
          item={item}
          animated={animated}
          cardWidth={cardWidth}
          selected={rowSelection[item.id] === true}
          locale={locale}
          {...handlers}
        />
      )}
      dropLine={CARD_DROP}
      skeleton={CARD_SKELETON}
      failure={COLLECTION_ROW_FAILED}
    />
  );
}

function CollectionCard({
  item,
  animated,
  cardWidth,
  selected,
  onToggleSelection,
  onEditCollectionItem,
  onDeleteCollectionItems,
  onAddCollectionItemsToOrder,
  onAddCollectionItemsToNewOrder,
  currency,
  locale,
  dateFormat,
}: CollectionTileHandlers & {
  readonly item: CollectionItem;
  readonly animated: boolean;
  readonly cardWidth: number;
  readonly selected: boolean;
  readonly locale: string;
}): React.JSX.Element {
  const { isItemPending } = useCollectionPending();
  const isCompact = cardWidth < 180;
  const itemLink = { kind: "item", id: item.itemId, externalId: item.itemExternalId } as const;

  return (
    <MediaCard selected={selected} className={cn(animated && "animate-data-in")}>
      <CollectionItemControls
        item={item}
        itemSize={cardWidth}
        variant="card"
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

      <MediaCardImage destination={itemLink} title={item.itemTitle} className="aspect-4/5">
        {item.itemImage ? (
          <img
            src={item.itemImage}
            alt={item.itemTitle}
            className={TILE_PICTURE_CLASS_NAME}
            loading="lazy"
          />
        ) : (
          <div className="flex size-full items-center justify-center">
            <HugeiconsIcon icon={PackageIcon} className="size-8 text-muted-foreground/40" />
          </div>
        )}
      </MediaCardImage>

      <MediaCardBody>
        <span className="flex min-w-0 items-center justify-between gap-2">
          <CategoryLabel category={item.itemCategory} />
          {item.itemScale && item.itemScale !== NO_SCALE ? (
            <span className="shrink-0 text-xs leading-4 text-muted-foreground tabular-nums">
              {item.itemScale}
            </span>
          ) : null}
        </span>
        <MediaCardTitle as="h3" title={item.itemTitle} destination={itemLink} />
        <span className="mt-auto flex min-w-0 items-baseline justify-between gap-2 pt-1">
          {isNoPrice(item.price) ? (
            <span className="shrink-0 text-xs leading-5 text-muted-foreground">No price</span>
          ) : (
            <span className="shrink-0 text-sm leading-5 font-medium tabular-nums">
              {formatCurrencyFromMinorUnits(item.price, currency, locale)}
            </span>
          )}
          {item.shop && !isCompact ? (
            <span
              className="min-w-0 truncate text-xs leading-4 text-muted-foreground"
              title={item.shop}
            >
              {item.shop}
            </span>
          ) : null}
        </span>
      </MediaCardBody>
    </MediaCard>
  );
}
