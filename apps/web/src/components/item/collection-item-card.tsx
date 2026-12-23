import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Delete01Icon,
  Edit03Icon,
  FolderAddIcon,
  Loading03Icon,
  MoveIcon,
} from "@hugeicons/core-free-icons";
import { COLLECTION_STATUSES } from "@myakiba/contracts/shared/constants";
import { SelectCell } from "@/components/cells/select-cell";
import {
  CollectionItemFields,
  EditedField,
  LoadingCollectionItemFields,
} from "@/components/item/collection-item-fields";
import { RecordLink } from "@/components/record-link";
import CollectionItemForm from "@/components/collection/collection-item-form";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import UnifiedItemMoveForm from "@/components/orders/unified-item-move-form";
import { Badge, ThemedBadge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { WriteConfirmDialog } from "@/components/write-confirm-dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { NavigateIcon } from "@/lib/icons";
import { getStatusVariant, ORDER_STATUS_COLORS } from "@/lib/orders";
import { cn } from "@/lib/utils";
import type { ItemCollectionEntry, ItemDetail, ItemRelatedOrder } from "@/components/item/types";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import type { Saving } from "@/data/client";

export function CollectionItemCard({
  label,
  collectionItem,
  item,
  externalId,
  relatedOrder,
  currency,
  locale,
  dateFormat,
  onEdit,
  onDelete,
  onMoveToExisting,
  onMoveToNew,
  isOrderActionPending,
  className,
}: {
  /** Tells this card from the Item's others. */
  readonly label?: string;
  readonly collectionItem: ItemCollectionEntry | null;
  readonly item: ItemDetail | undefined;
  readonly externalId: number;
  readonly relatedOrder: ItemRelatedOrder | undefined;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onEdit: (change: CollectionItemChange) => Saving;
  readonly onDelete: (collectionIds: ReadonlySet<string>) => Saving;
  readonly onMoveToExisting: (
    targetOrderId: string,
    collectionIds: ReadonlySet<string>,
    orderIds?: ReadonlySet<string>,
  ) => Saving;
  readonly onMoveToNew: (values: NewOrder, collectionIds: ReadonlySet<string>) => Saving;
  readonly isOrderActionPending: boolean;
  readonly className?: string;
}): ReactNode {
  const release = item?.releases.find((r) => r.id === collectionItem?.releaseId);

  const editTrigger = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground"
      disabled={!collectionItem || !item}
    >
      <HugeiconsIcon icon={Edit03Icon} className="size-3.5" />
      <span className="sr-only">Edit collection item</span>
    </Button>
  );

  const listTrigger = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground"
      disabled={!item || collectionItem?.status !== "Owned"}
      title={
        collectionItem?.status === "Owned"
          ? "Add collection item to List"
          : "Only owned collection items can be added to Lists"
      }
    >
      <HugeiconsIcon icon={FolderAddIcon} className="size-3.5" />
      <span className="sr-only">Add collection item to List</span>
    </Button>
  );

  const moveTrigger = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground"
      disabled={!collectionItem || !item || isOrderActionPending}
    >
      <HugeiconsIcon
        icon={isOrderActionPending ? Loading03Icon : MoveIcon}
        className={cn("size-3.5", isOrderActionPending && "animate-spin")}
      />
      <span className="sr-only">{collectionItem?.orderId ? "Move item" : "Assign order"}</span>
    </Button>
  );

  const deleteTrigger = (
    <Button
      variant="ghost"
      size="icon-sm"
      className="text-muted-foreground"
      disabled={!collectionItem || !item}
    >
      <HugeiconsIcon icon={Delete01Icon} className="size-3.5" />
      <span className="sr-only">Delete collection item</span>
    </Button>
  );

  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex flex-col gap-5", className)}
      aria-busy={!collectionItem}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2">
          {collectionItem ? (
            <>
              {collectionItem.orderId ? (
                <EditedField collectionItem={collectionItem} onEdit={onEdit} field="status">
                  {(edit) => (
                    <SelectCell
                      label="Status"
                      options={COLLECTION_STATUSES}
                      colorMap={ORDER_STATUS_COLORS}
                      fitContent
                      {...edit}
                    />
                  )}
                </EditedField>
              ) : (
                <ThemedBadge
                  variant={getStatusVariant(collectionItem.status)}
                  className="my-1 animate-data-in"
                >
                  {collectionItem.status}
                </ThemedBadge>
              )}
              {relatedOrder ? (
                <Badge
                  variant="secondary"
                  className="group/order my-1 min-w-0 shrink animate-data-in"
                  render={
                    <RecordLink
                      record={{ kind: "order", id: relatedOrder.id }}
                      title={relatedOrder.title}
                    />
                  }
                >
                  <span className="truncate font-normal group-hover/order:underline">
                    {relatedOrder.title}
                  </span>
                  <HugeiconsIcon icon={NavigateIcon} strokeWidth={2} />
                </Badge>
              ) : null}
            </>
          ) : (
            <Skeleton className="my-1 h-5 w-16 rounded-sm" />
          )}
        </div>
        <div className="flex items-center -mr-2">
          {collectionItem && item ? (
            <CollectionItemForm
              renderTrigger={editTrigger}
              itemData={{
                ...collectionItem,
                id: collectionItem.id,
                itemExternalId: externalId,
                itemTitle: item.title,
                itemImage: item.image,
                releaseDate: release?.date ?? null,
                releasePrice: release?.price ?? null,
                releaseCurrency: release?.priceCurrency ?? null,
                releaseBarcode: release?.barcode ?? null,
                releaseType: release?.type ?? null,
              }}
              callbackFn={onEdit}
              currency={currency}
              dateFormat={dateFormat}
            />
          ) : (
            editTrigger
          )}

          {collectionItem && item ? (
            <AddToListsDialog
              targets={[{ type: "collectionItem", id: collectionItem.id }]}
              targetTitle={item.title}
              renderTrigger={listTrigger}
            />
          ) : (
            listTrigger
          )}

          {collectionItem && item ? (
            <UnifiedItemMoveForm
              renderTrigger={moveTrigger}
              selectedItems={{
                collectionIds: new Set([collectionItem.id]),
                orderIds: collectionItem.orderId
                  ? new Set([collectionItem.orderId])
                  : new Set<string>(),
              }}
              onMoveToExisting={onMoveToExisting}
              onMoveToNew={onMoveToNew}
              currency={currency}
              intent={collectionItem.orderId ? "move" : "add"}
            />
          ) : (
            moveTrigger
          )}

          {collectionItem && item ? (
            <WriteConfirmDialog
              renderTrigger={deleteTrigger}
              title="Delete item?"
              description="This will permanently remove this item from your collection."
              onConfirm={() => onDelete(new Set([collectionItem.id]))}
            />
          ) : (
            deleteTrigger
          )}
        </div>
      </div>

      {collectionItem && item ? (
        <CollectionItemFields
          collectionItem={collectionItem}
          onEdit={onEdit}
          item={item}
          currency={currency}
          locale={locale}
          dateFormat={dateFormat}
        />
      ) : (
        <LoadingCollectionItemFields />
      )}
    </div>
  );
}
