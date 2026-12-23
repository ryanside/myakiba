import {
  Delete02Icon,
  Edit03Icon,
  FolderAddIcon,
  Loading03Icon,
  MoreHorizontalIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import type { Currency } from "@myakiba/contracts/shared/types";
import { MoveToEndItems, RowDragHandle } from "@/components/arranged-rows";
import type { MoveToEnd } from "@/components/arranged-rows";
import { RecordLink } from "@/components/record-link";
import { useState } from "react";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import { OrderForm } from "@/components/orders/order-form";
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
import { cn } from "@/lib/utils";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";

export function OrderControls({
  order,
  itemSize,
  variant,
  isPending,
  isSelected,
  onEditOrder,
  onDeleteOrders,
  onToggleSelection,
  onMoveToEnd,
  currency,
}: {
  readonly order: Order;
  readonly itemSize: number;
  readonly variant: "card" | "media";
  readonly isPending: boolean;
  readonly isSelected: boolean;
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  readonly onToggleSelection: () => void;
  /** Given while the Orders can be dragged. */
  readonly onMoveToEnd?: MoveToEnd | undefined;
  readonly currency: Currency;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const [addToListsOpen, setAddToListsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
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
          label={`${isSelected ? "Deselect" : "Select"} ${order.title}`}
        />
        {onMoveToEnd ? (
          <RowDragHandle id={order.orderId} title={order.title} surface="tile" />
        ) : null}
        <OrderForm
          renderTrigger={
            <ItemControl disabled={isPending} title="Edit order">
              <HugeiconsIcon icon={Edit03Icon} />
              <span className="sr-only">Edit order</span>
            </ItemControl>
          }
          type="edit-order"
          orderData={order}
          callbackFn={onEditOrder}
          currency={currency}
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
                  render={<RecordLink record={{ kind: "order", id: order.orderId }} />}
                >
                  <HugeiconsIcon icon={ViewIcon} />
                  View details
                </DropdownMenuLinkItem>
                <DropdownMenuItem
                  onClick={() => {
                    setMenuOpen(false);
                    setAddToListsOpen(true);
                  }}
                >
                  <HugeiconsIcon icon={FolderAddIcon} />
                  Add to List
                </DropdownMenuItem>
              </DropdownMenuGroup>
              {onMoveToEnd ? (
                <>
                  <DropdownMenuSeparator />
                  <MoveToEndItems id={order.orderId} onMoveToEnd={onMoveToEnd} />
                </>
              ) : null}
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
                  Delete order
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          ) : null}
        </DropdownMenu>
      </ItemControls>
      <AddToListsDialog
        open={addToListsOpen}
        onOpenChange={setAddToListsOpen}
        targets={[{ type: "order", id: order.orderId }]}
        targetTitle={order.title}
      />
      <WriteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Delete order?"
        description='This will permanently delete this order and all its items. Items with "Owned" status will not be deleted. You can delete owned items in the collection tab.'
        onConfirm={() => onDeleteOrders(new Set([order.orderId]))}
      />
    </>
  );
}
