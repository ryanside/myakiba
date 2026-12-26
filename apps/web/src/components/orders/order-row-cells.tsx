import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import FolderAddIcon from "@hugeicons/core-free-icons/FolderAddIcon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import ViewIcon from "@hugeicons/core-free-icons/ViewIcon";
import { MoveToEndItems } from "@/components/arranged-rows";
import { RecordLink } from "@/components/record-link";
import type { Row } from "@tanstack/react-table";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";
import { cn } from "@/lib/utils";
import { OrderForm } from "./order-form";

export function OrderItemCountCell({ row }: { readonly row: Row<Order> }): React.JSX.Element {
  const { itemCount } = row.original;
  return (
    <Button
      type="button"
      variant="ghost"
      className="pr-0 tabular-nums"
      aria-expanded={row.getIsExpanded()}
      onClick={() => row.getToggleExpandedHandler()()}
    >
      {itemCount}
      <span className="sr-only"> items</span>
    </Button>
  );
}

export function OrderActionsCell({
  order,
  isPending,
  onEditOrder,
  onDeleteOrders,
  currency,
  dateFormat,
}: {
  readonly order: Order;
  readonly isPending: boolean;
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
}): React.JSX.Element {
  const [addToListsOpen, setAddToListsOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-end gap-0.5">
        <OrderForm
          renderTrigger={
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isPending}
              className="text-muted-foreground"
            >
              <HugeiconsIcon icon={Edit03Icon} />
              <span className="sr-only">Edit order</span>
            </Button>
          }
          type="edit-order"
          orderData={order}
          callbackFn={onEditOrder}
          currency={currency}
          dateFormat={dateFormat}
        />
        <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
          <DropdownMenuTrigger
            render={
              <Button variant="ghost" size="icon-sm" disabled={isPending}>
                <span className="sr-only">Open menu</span>
                <HugeiconsIcon
                  icon={isPending ? Loading03Icon : MoreHorizontalIcon}
                  className={cn(isPending && "animate-spin")}
                />
              </Button>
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
                  <HugeiconsIcon icon={Delete02Icon} />
                  Delete order
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          ) : null}
        </DropdownMenu>
      </div>
      <AddToListsDialog
        open={addToListsOpen}
        onOpenChange={setAddToListsOpen}
        targets={[{ type: "order", id: order.orderId }]}
        targetTitle={order.title}
      />
    </>
  );
}
