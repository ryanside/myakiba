import { TrashIcon } from "@/components/icons/trash-icon";
import { PencilIcon } from "@/components/icons/pencil-icon";
import { FolderPlusIcon } from "@/components/icons/folder-plus-icon";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { MoreHorizontalIcon } from "@/components/icons/more-horizontal-icon";
import { EyeIcon } from "@/components/icons/eye-icon";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { MoveToEndItems, RowDragHandle } from "@/components/arranged-rows";
import { RecordLink } from "@/components/record-link";
import { useState } from "react";
import type { ReactElement } from "react";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import { OrderForm } from "@/components/orders/order-form";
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
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";

export type OrderHandlers = {
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
};

export function OrderControls({
  order,
  itemSize,
  variant,
  isPending,
  isSelected,
  onToggleSelection,
  ...handlers
}: OrderHandlers & {
  readonly order: Order;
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
        label={`${isSelected ? "Deselect" : "Select"} ${order.title}`}
      />
      <RowDragHandle id={order.orderId} title={order.title} surface="tile" />
      <OrderActions
        order={order}
        {...handlers}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
        editTrigger={
          <ItemControl disabled={isPending} title="Edit order">
            <PencilIcon />
            <span className="sr-only">Edit order</span>
          </ItemControl>
        }
        menuTrigger={
          <ItemControl disabled={isPending} title="More actions">
            {isPending ? <Loader3Icon className="animate-spin" /> : <MoreHorizontalIcon />}
            <span className="sr-only">Open menu</span>
          </ItemControl>
        }
      />
    </ItemControls>
  );
}

export function OrderActions({
  order,
  menuOpen,
  onMenuOpenChange: setMenuOpen,
  editTrigger,
  menuTrigger,
  onEditOrder,
  onDeleteOrders,
  currency,
  dateFormat,
}: OrderHandlers & {
  readonly order: Order;
  readonly menuOpen: boolean;
  readonly onMenuOpenChange: (open: boolean) => void;
  readonly editTrigger: ReactElement;
  readonly menuTrigger: ReactElement;
}): React.JSX.Element {
  const [addToListsOpen, setAddToListsOpen] = useState(false);

  return (
    <>
      <OrderForm
        renderTrigger={editTrigger}
        type="edit-order"
        orderData={order}
        callbackFn={onEditOrder}
        currency={currency}
        dateFormat={dateFormat}
      />
      <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
        <DropdownMenuTrigger render={menuTrigger} />
        {menuOpen ? (
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLinkItem
                render={<RecordLink record={{ kind: "order", id: order.orderId }} />}
              >
                <EyeIcon />
                View details
              </DropdownMenuLinkItem>
              <DropdownMenuItem
                onClick={() => {
                  setMenuOpen(false);
                  setAddToListsOpen(true);
                }}
              >
                <FolderPlusIcon />
                Add to List
              </DropdownMenuItem>
            </DropdownMenuGroup>
            <MoveToEndItems id={order.orderId} />
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setMenuOpen(false);
                  return onDeleteOrders(new Set([order.orderId]));
                }}
              >
                <TrashIcon />
                Delete order
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        ) : null}
      </DropdownMenu>
      <AddToListsDialog
        open={addToListsOpen}
        onOpenChange={setAddToListsOpen}
        targets={[{ type: "order", id: order.orderId }]}
        targetTitle={order.title}
      />
    </>
  );
}
