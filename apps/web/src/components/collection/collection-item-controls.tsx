import {
  Delete02Icon,
  Edit03Icon,
  FolderAddIcon,
  Loading03Icon,
  MoreHorizontalIcon,
  MoveIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { useState } from "react";
import { MoveToEndItems, RowDragHandle } from "@/components/arranged-rows";
import CollectionItemForm from "@/components/collection/collection-item-form";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import UnifiedItemMoveForm from "@/components/orders/unified-item-move-form";
import { WriteConfirmDialog } from "@/components/write-confirm-dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ItemControl, ItemControls, ItemControlsSelection } from "@/components/ui/item-controls";
import { OpenOnMfcMenuItem } from "@/components/open-on-mfc-menu-item";
import { cn } from "@/lib/utils";
import type { Saving } from "@/data/client";
import { RecordLink } from "@/components/record-link";

export function CollectionItemControls({
  item,
  itemSize,
  variant,
  isPending,
  isSelected,
  onEditCollectionItem,
  onDeleteCollectionItems,
  onAddCollectionItemsToOrder,
  onAddCollectionItemsToNewOrder,
  onToggleSelection,
  currency,
  dateFormat,
}: {
  readonly item: CollectionItem;
  readonly itemSize: number;
  readonly variant: "card" | "media";
  readonly isPending: boolean;
  readonly isSelected: boolean;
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
  readonly onToggleSelection: () => void;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const [addToListsOpen, setAddToListsOpen] = useState(false);
  const [assignOrderOpen, setAssignOrderOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const selectedItems = {
    collectionIds: new Set([item.id]),
    orderIds: item.orderId ? new Set([item.orderId]) : new Set<string>(),
  };
  let controlsSize: "xs" | "sm" | "md" | "lg" = "lg";
  if (itemSize < 150) controlsSize = "xs";
  else if (itemSize < 180) controlsSize = "sm";
  else if (itemSize < 240) controlsSize = "md";

  return (
    <>
      <ItemControls variant={variant} size={controlsSize} active={isSelected || menuOpen}>
        <ItemControlsSelection
          checked={isSelected}
          onCheckedChange={onToggleSelection}
          label={`${isSelected ? "Deselect" : "Select"} ${item.itemTitle}`}
        />
        <RowDragHandle id={item.id} title={item.itemTitle} surface="tile" />
        <CollectionItemForm
          renderTrigger={
            <ItemControl disabled={isPending} title="Edit item">
              <HugeiconsIcon icon={Edit03Icon} />
              <span className="sr-only">Edit item</span>
            </ItemControl>
          }
          itemData={item}
          callbackFn={onEditCollectionItem}
          currency={currency}
          dateFormat={dateFormat}
        />
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            render={
              <ItemControl disabled={isPending} title="More actions">
                <HugeiconsIcon
                  icon={isPending ? Loading03Icon : MoreHorizontalIcon}
                  className={cn(isPending && "animate-spin")}
                />
                <span className="sr-only">Open menu</span>
              </ItemControl>
            }
          />
          {menuOpen ? (
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuLinkItem
                  render={
                    <RecordLink
                      record={{ kind: "item", id: item.itemId, externalId: item.itemExternalId }}
                    />
                  }
                >
                  <HugeiconsIcon icon={ViewIcon} />
                  View details
                </DropdownMenuLinkItem>
                <OpenOnMfcMenuItem externalId={item.itemExternalId} />
                <DropdownMenuItem
                  onClick={() => {
                    setMenuOpen(false);
                    setAddToListsOpen(true);
                  }}
                >
                  <HugeiconsIcon icon={FolderAddIcon} />
                  Add to List
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setMenuOpen(false);
                    setAssignOrderOpen(true);
                  }}
                >
                  <HugeiconsIcon icon={MoveIcon} />
                  Assign order
                </DropdownMenuItem>
              </DropdownMenuGroup>
              <MoveToEndItems id={item.id} />
              <DropdownMenuSeparator />
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => {
                    setMenuOpen(false);
                    setDeleteOpen(true);
                  }}
                >
                  <HugeiconsIcon icon={Delete02Icon} />
                  Delete item
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          ) : null}
        </DropdownMenu>
      </ItemControls>
      <UnifiedItemMoveForm
        open={assignOrderOpen}
        onOpenChange={setAssignOrderOpen}
        selectedItems={selectedItems}
        onMoveToExisting={onAddCollectionItemsToOrder}
        onMoveToNew={onAddCollectionItemsToNewOrder}
        currency={currency}
        intent="add"
      />
      <AddToListsDialog
        open={addToListsOpen}
        onOpenChange={setAddToListsOpen}
        targets={[{ type: "collectionItem", id: item.id }]}
        targetTitle={item.itemTitle}
      />
      <WriteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete item?"
        description="This will permanently remove this item from your collection."
        onConfirm={() => onDeleteCollectionItems(new Set([item.id]))}
      />
    </>
  );
}
