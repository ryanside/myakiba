import { useState } from "react";
import { PencilIcon } from "@/components/icons/pencil-icon";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { MoreHorizontalIcon } from "@/components/icons/more-horizontal-icon";
import type { Row } from "@tanstack/react-table";
import type { Order } from "@myakiba/contracts/orders/types";
import { Button } from "@/components/ui/button";
import { OrderActions } from "./order-controls";
import type { OrderHandlers } from "./order-controls";

export function OrderItemCountCell({ row }: { readonly row: Row<Order> }): React.JSX.Element {
  const { itemCount } = row.original;
  return (
    <Button
      type="button"
      variant="ghost"
      className="-mr-px pr-0 tabular-nums"
      aria-expanded={row.getIsExpanded()}
      onClick={() => row.getToggleExpandedHandler()()}
    >
      {itemCount}
      <span className="sr-only"> items</span>
    </Button>
  );
}

export function OrderActionsCell({
  isPending,
  ...actions
}: OrderHandlers & {
  readonly order: Order;
  readonly isPending: boolean;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex items-center justify-end gap-0.5">
      <OrderActions
        {...actions}
        menuOpen={menuOpen}
        onMenuOpenChange={setMenuOpen}
        editTrigger={
          <Button
            variant="ghost"
            size="icon-sm"
            disabled={isPending}
            className="text-muted-foreground"
          >
            <PencilIcon />
            <span className="sr-only">Edit order</span>
          </Button>
        }
        menuTrigger={
          <Button variant="ghost" size="icon-sm" disabled={isPending}>
            <span className="sr-only">Open menu</span>
            {isPending ? <Loader3Icon className="animate-spin" /> : <MoreHorizontalIcon />}
          </Button>
        }
      />
    </div>
  );
}
