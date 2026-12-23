import {
  Cancel01Icon,
  Delete01Icon,
  FolderAddIcon,
  GitMergeIcon,
  MoveIcon,
  PaintBucketIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { ItemFill } from "@myakiba/contracts/collection/fill";
import type { OrderFill } from "@myakiba/contracts/orders/fill";
import type { NewOrder } from "@myakiba/contracts/orders/schema";
import { SavedFillMenu } from "@/components/fill/saved-fill-menu";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import { OrderForm } from "@/components/orders/order-form";
import UnifiedItemMoveForm from "@/components/orders/unified-item-move-form";
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from "@/components/ui/action-bar";
import { WriteConfirmDialog } from "@/components/write-confirm-dialog";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { Saving } from "@/data/client";
import { MAX_LIST_BATCH_SIZE } from "@myakiba/contracts/lists/schema";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { cn } from "@/lib/utils";

const OWNED_ITEMS_DELETE_HINT =
  'Items with "Owned" status will not be deleted. You can delete owned items in the collection tab.';

const showsCap = (max: number): string => ` (max ${max.toLocaleString("en-US")})`;

export function OrdersActionBar({
  selectedOrderIds,
  filteredOutOrderCount,
  selectedItems,
  onClearOrderSelection,
  onClearSelection,
  onMerge,
  onSplit,
  onDeleteOrders,
  onMoveItem,
  onDeleteItems,
  onFillOrders,
  onFillItems,
  isMerging,
  isSplitting,
  isDeletingOrders,
  isDeletingItems,
  isMovingItems,
  isFillingOrders,
  isFillingItems,
}: {
  readonly selectedOrderIds: ReadonlySet<string>;
  /** How many of the selected Orders the page's filters leave out of the list. */
  readonly filteredOutOrderCount: number;
  readonly selectedItems: {
    readonly collectionIds: ReadonlySet<string>;
    readonly orderIds: ReadonlySet<string>;
  };
  readonly onClearOrderSelection: () => void;
  readonly onClearSelection: () => void;
  readonly onMerge: (values: NewOrder, orderIds: ReadonlySet<string>) => Saving;
  readonly onSplit: (values: NewOrder, collectionIds: ReadonlySet<string>) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  readonly onMoveItem: (
    targetOrderId: string,
    collectionIds: ReadonlySet<string>,
    orderIds?: ReadonlySet<string>,
  ) => Saving;
  readonly onDeleteItems: (collectionIds: ReadonlySet<string>) => Saving;
  readonly onFillOrders: (orderIds: ReadonlySet<string>, fill: OrderFill) => Saving;
  readonly onFillItems: (collectionIds: ReadonlySet<string>, fill: ItemFill) => Saving;
  readonly isMerging: boolean;
  readonly isSplitting: boolean;
  readonly isDeletingOrders: boolean;
  readonly isDeletingItems: boolean;
  readonly isMovingItems: boolean;
  readonly isFillingOrders: boolean;
  readonly isFillingItems: boolean;
}): React.JSX.Element {
  const { currency } = useUserPreferences();
  const isFilling = isFillingOrders || isFillingItems;
  const selectedItemCount = selectedItems.collectionIds.size;
  const selectionParts: string[] = [];
  if (selectedOrderIds.size > 0) {
    selectionParts.push(
      `${selectedOrderIds.size.toLocaleString("en-US")} ${selectedOrderIds.size === 1 ? "order" : "orders"}`,
    );
  }
  if (selectedItemCount > 0) {
    selectionParts.push(`${selectedItemCount} ${selectedItemCount === 1 ? "item" : "items"}`);
  }
  const overWriteCap = selectedOrderIds.size > WRITE_LIMITS.ids;
  const writeCap = overWriteCap ? showsCap(WRITE_LIMITS.ids) : "";
  const overListCap = selectedOrderIds.size > MAX_LIST_BATCH_SIZE;
  const listCap = overListCap ? showsCap(MAX_LIST_BATCH_SIZE) : "";
  const listTargets = Array.from(selectedOrderIds, (id) => ({ type: "order" as const, id }));

  return (
    <ActionBar
      open={selectedOrderIds.size > 0 || selectedItemCount > 0}
      onOpenChange={(open) => {
        if (!open) onClearSelection();
      }}
    >
      <ActionBarSelection className="border-none">
        {selectionParts.join(", ")} selected
        {filteredOutOrderCount > 0 &&
          ` · ${filteredOutOrderCount.toLocaleString("en-US")} ${selectedItemCount > 0 ? "orders " : ""}filtered out`}
      </ActionBarSelection>
      <ActionBarSeparator />
      <ActionBarGroup>
        <OrderForm
          renderTrigger={
            <ActionBarItem
              disabled={selectedOrderIds.size < 2 || overWriteCap || isMerging}
              onSelect={(event) => event.preventDefault()}
              variant="default"
            >
              <HugeiconsIcon icon={GitMergeIcon} />
              <span className={cn(!overWriteCap && "hidden md:block")}>
                {isMerging ? "Merging..." : `Merge${writeCap}`}
              </span>
            </ActionBarItem>
          }
          orderIds={selectedOrderIds}
          callbackFn={onMerge}
          type="merge"
          clearSelections={onClearSelection}
          currency={currency}
        />
        <UnifiedItemMoveForm
          renderTrigger={
            <ActionBarItem
              disabled={selectedItemCount === 0 || isMovingItems || isSplitting}
              onSelect={(event) => event.preventDefault()}
              variant="default"
            >
              <HugeiconsIcon icon={MoveIcon} />
              <span className="hidden md:block">
                {isMovingItems || isSplitting ? "Moving..." : "Move Item"}
              </span>
            </ActionBarItem>
          }
          selectedItems={selectedItems}
          onMoveToExisting={onMoveItem}
          onMoveToNew={onSplit}
          clearSelections={onClearSelection}
          currency={currency}
        />
        <SavedFillMenu
          rows={[
            { target: "orders", ids: selectedOrderIds, onFill: onFillOrders },
            { target: "orderItems", ids: selectedItems.collectionIds, onFill: onFillItems },
          ]}
          currency={currency}
          trigger={
            <ActionBarItem
              disabled={(selectedOrderIds.size === 0 && selectedItemCount === 0) || isFilling}
              onSelect={(event) => event.preventDefault()}
              variant="default"
            >
              <HugeiconsIcon icon={PaintBucketIcon} />
              <span>Fill</span>
            </ActionBarItem>
          }
        />
        <AddToListsDialog
          targets={listTargets}
          targetTitle={
            selectedOrderIds.size === 1
              ? "the selected order"
              : `the ${selectedOrderIds.size.toLocaleString("en-US")} selected orders`
          }
          onSuccess={onClearOrderSelection}
          renderTrigger={
            <ActionBarItem
              aria-label={`Add selected orders to List${listCap}`}
              disabled={selectedOrderIds.size === 0 || overListCap}
              onSelect={(event) => event.preventDefault()}
              variant="default"
            >
              <HugeiconsIcon icon={FolderAddIcon} />
              <span className={cn(!overListCap && "hidden md:block")}>
                Add Orders to List{listCap}
              </span>
            </ActionBarItem>
          }
        />
        <WriteConfirmDialog
          renderTrigger={
            <ActionBarItem
              disabled={selectedOrderIds.size === 0 || overWriteCap || isDeletingOrders}
              onSelect={(event) => event.preventDefault()}
              variant="destructive"
            >
              <HugeiconsIcon icon={Delete01Icon} />
              <span>{isDeletingOrders ? "Deleting Orders" : `Delete Orders${writeCap}`}</span>
            </ActionBarItem>
          }
          title={`Delete ${selectedOrderIds.size.toLocaleString("en-US")} ${selectedOrderIds.size === 1 ? "order" : "orders"}?`}
          description={OWNED_ITEMS_DELETE_HINT}
          onConfirm={() => onDeleteOrders(selectedOrderIds)}
        />
        <WriteConfirmDialog
          renderTrigger={
            <ActionBarItem
              disabled={selectedItemCount === 0 || isDeletingItems}
              onSelect={(event) => event.preventDefault()}
              variant="destructive"
            >
              <HugeiconsIcon icon={Delete01Icon} />
              <span>{isDeletingItems ? "Deleting Items" : "Delete Items"}</span>
            </ActionBarItem>
          }
          title={`Delete ${selectedItemCount} ${selectedItemCount === 1 ? "item" : "items"}?`}
          description={OWNED_ITEMS_DELETE_HINT}
          onConfirm={() => onDeleteItems(selectedItems.collectionIds)}
        />
      </ActionBarGroup>
      <ActionBarSeparator />
      <ActionBarClose aria-label="Clear selection">
        <HugeiconsIcon icon={Cancel01Icon} />
      </ActionBarClose>
    </ActionBar>
  );
}
