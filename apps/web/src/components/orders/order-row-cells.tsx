import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import type { Row } from "@tanstack/react-table";
import type { Order } from "@myakiba/contracts/orders/types";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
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
            <HugeiconsIcon icon={Edit03Icon} />
            <span className="sr-only">Edit order</span>
          </Button>
        }
        menuTrigger={
          <Button variant="ghost" size="icon-sm" disabled={isPending}>
            <span className="sr-only">Open menu</span>
            <HugeiconsIcon
              icon={isPending ? Loading03Icon : MoreHorizontalIcon}
              className={cn(isPending && "animate-spin")}
            />
          </Button>
        }
      />
    </div>
  );
}
