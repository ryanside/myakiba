import { XIcon } from "@/components/icons/x-icon";
import { TrashIcon } from "@/components/icons/trash-icon";
import { FolderPlusIcon } from "@/components/icons/folder-plus-icon";
import { BranchMergeIcon } from "@/components/icons/branch-merge-icon";
import { ArrowMoveIcon } from "@/components/icons/arrow-move-icon";
import { PaintPotIcon } from "@/components/icons/paint-pot-icon";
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
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { Saving } from "@/data/client";
import { MAX_LIST_BATCH_SIZE } from "@myakiba/contracts/lists/schema";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { capPassed, countOf, filteredOutText } from "@/lib/list-text";
import { cn } from "@/lib/utils";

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
  const { currency, dateFormat } = useUserPreferences();
  const isFilling = isFillingOrders || isFillingItems;
  const selectedItemCount = selectedItems.collectionIds.size;
  const selectionParts: string[] = [];
  if (selectedOrderIds.size > 0) {
    selectionParts.push(countOf(selectedOrderIds.size, "order"));
  }
  if (selectedItemCount > 0) {
    selectionParts.push(countOf(selectedItemCount, "item"));
  }
  const writeCap = capPassed(selectedOrderIds.size, WRITE_LIMITS.ids);
  const listCap = capPassed(selectedOrderIds.size, MAX_LIST_BATCH_SIZE);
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
        {filteredOutText(filteredOutOrderCount, selectedItemCount > 0 ? "orders " : "")}
      </ActionBarSelection>
      <ActionBarSeparator />
      <ActionBarGroup>
        <OrderForm
          renderTrigger={
            <ActionBarItem
              disabled={selectedOrderIds.size < 2 || writeCap !== "" || isMerging}
              variant="default"
            >
              <BranchMergeIcon />
              <span className={cn(writeCap === "" && "hidden md:block")}>
                {isMerging ? "Merging..." : `Merge${writeCap}`}
              </span>
            </ActionBarItem>
          }
          orderIds={selectedOrderIds}
          callbackFn={onMerge}
          type="merge"
          clearSelections={onClearSelection}
          currency={currency}
          dateFormat={dateFormat}
        />
        <UnifiedItemMoveForm
          renderTrigger={
            <ActionBarItem
              disabled={selectedItemCount === 0 || isMovingItems || isSplitting}
              variant="default"
            >
              <ArrowMoveIcon />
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
              variant="default"
            >
              <PaintPotIcon />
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
              disabled={selectedOrderIds.size === 0 || listCap !== ""}
              variant="default"
            >
              <FolderPlusIcon />
              <span className={cn(listCap === "" && "hidden md:block")}>
                Add Orders to List{listCap}
              </span>
            </ActionBarItem>
          }
        />
        <ActionBarItem
          disabled={selectedOrderIds.size === 0 || writeCap !== "" || isDeletingOrders}
          onClick={() => onDeleteOrders(selectedOrderIds)}
          variant="destructive"
        >
          <TrashIcon />
          <span>{isDeletingOrders ? "Deleting Orders" : `Delete Orders${writeCap}`}</span>
        </ActionBarItem>
        <ActionBarItem
          disabled={selectedItemCount === 0 || isDeletingItems || isDeletingOrders}
          onClick={() => onDeleteItems(selectedItems.collectionIds)}
          variant="destructive"
        >
          <TrashIcon />
          <span>{isDeletingItems ? "Removing Items" : "Remove Items"}</span>
        </ActionBarItem>
      </ActionBarGroup>
      <ActionBarSeparator />
      <ActionBarClose aria-label="Clear selection">
        <XIcon />
      </ActionBarClose>
    </ActionBar>
  );
}
