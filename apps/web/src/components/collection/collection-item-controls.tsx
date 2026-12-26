import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import FolderAddIcon from "@hugeicons/core-free-icons/FolderAddIcon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import MoveIcon from "@hugeicons/core-free-icons/MoveIcon";
import ViewIcon from "@hugeicons/core-free-icons/ViewIcon";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { CollectionItemChange } from "@/queries/collection";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { useState } from "react";
import type { ReactElement } from "react";
import { MoveToEndItems, RowDragHandle } from "@/components/arranged-rows";
import CollectionItemForm from "@/components/collection/collection-item-form";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import UnifiedItemMoveForm from "@/components/orders/unified-item-move-form";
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

export type CollectionItemHandlers = {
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

export function CollectionItemControls({
  item,
  itemSize,
  variant,
  isPending,
  isSelected,
  onToggleSelection,
  ...handlers
}: CollectionItemHandlers & {
  readonly item: CollectionItem;
  readonly itemSize: number;
  readonly variant: "card" | "media";
  readonly isPending: boolean;
  readonly isSelected: boolean;
  readonly onToggleSelection: () => void;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  let controlsSize: "xs" | "sm" | "md" | "lg" = "lg";
  if (itemSize < 150) controlsSize = "xs";
  else if (itemSize < 180) controlsSize = "sm";
  else if (itemSize < 240) controlsSize = "md";

  return (
    <ItemControls variant={variant} size={controlsSize} active={isSelected || menuOpen}>
      <ItemControlsSelection
        checked={isSelected}
        onCheckedChange={onToggleSelection}
        label={`${isSelected ? "Deselect" : "Select"} ${item.itemTitle}`}
      />
      <RowDragHandle id={item.id} title={item.itemTitle} surface="tile" />
      <CollectionItemActions
        item={item}
        {...handlers}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
        editTrigger={
          <ItemControl disabled={isPending} title="Edit item">
            <HugeiconsIcon icon={Edit03Icon} />
            <span className="sr-only">Edit item</span>
          </ItemControl>
        }
        menuTrigger={
          <ItemControl disabled={isPending} title="More actions">
            <HugeiconsIcon
              icon={isPending ? Loading03Icon : MoreHorizontalIcon}
              className={cn(isPending && "animate-spin")}
            />
            <span className="sr-only">Open menu</span>
          </ItemControl>
        }
      />
    </ItemControls>
  );
}

export function CollectionItemActions({
  item,
  menuOpen,
  onMenuOpenChange: setMenuOpen,
  editTrigger,
  menuTrigger,
  onEditCollectionItem,
  onDeleteCollectionItems,
  onAddCollectionItemsToOrder,
  onAddCollectionItemsToNewOrder,
  currency,
  dateFormat,
}: CollectionItemHandlers & {
  readonly item: CollectionItem;
  readonly menuOpen: boolean;
  readonly onMenuOpenChange: (open: boolean) => void;
  readonly editTrigger: ReactElement;
  readonly menuTrigger: ReactElement;
}): React.JSX.Element {
  const [addToListsOpen, setAddToListsOpen] = useState(false);
  const [assignOrderOpen, setAssignOrderOpen] = useState(false);
  const selectedItems = {
    collectionIds: new Set([item.id]),
    orderIds: item.orderId ? new Set([item.orderId]) : new Set<string>(),
  };

  return (
    <>
      <CollectionItemForm
        renderTrigger={editTrigger}
        itemData={item}
        callbackFn={onEditCollectionItem}
        currency={currency}
        dateFormat={dateFormat}
      />
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger render={menuTrigger} />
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
                  return onDeleteCollectionItems(new Set([item.id]));
                }}
              >
                <HugeiconsIcon icon={Delete02Icon} />
                Delete item
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        ) : null}
      </DropdownMenu>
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
    </>
  );
}
