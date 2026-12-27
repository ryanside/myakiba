import type { ReactNode } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Delete02Icon from "@hugeicons/core-free-icons/Delete02Icon";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import FolderAddIcon from "@hugeicons/core-free-icons/FolderAddIcon";
import PackageIcon from "@hugeicons/core-free-icons/PackageIcon";
import type { Order } from "@myakiba/contracts/orders/types";
import { ORDER_STATUSES, SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { DateFormat, Currency } from "@myakiba/contracts/shared/types";
import { Button } from "@/components/ui/button";
import { ControlTooltip } from "@/components/ui/control-tooltip";
import { OrderForm } from "@/components/orders/order-form";
import { InlineTextCell } from "@/components/cells/inline-text-cell";
import { PopoverReleaseDateCell } from "@/components/cells/popover-release-date-cell";
import { SelectCell } from "@/components/cells/select-cell";
import { InlineShopCell } from "@/components/vocabulary-fields";
import { ORDER_STATUS_COLORS, orderTitleGiven } from "@/lib/orders";
import type { EditOrderField } from "@/lib/orders";
import { OverdueBadge } from "@/components/orders/overdue-badge";
import { PaymentBadge } from "@/components/orders/payment";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";
import { cn } from "@/lib/utils";

// Status with its Paid badge, shop, shipping method, item count and release date. They are as wide
// as usual values, so the line wraps while it loads where it wraps once it has.
const META_SKELETON_WIDTHS = ["w-34", "w-16", "w-36", "w-11", "w-31"] as const;

export function OrderHero({
  order,
  isDeleting,
  currency,
  dateFormat,
  onEditField,
  onEditOrder,
  onDeleteOrder,
}: {
  readonly order: Order | undefined;
  readonly isDeleting: boolean;
  readonly currency: Currency;
  readonly dateFormat: DateFormat;
  readonly onEditField: EditOrderField;
  readonly onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  readonly onDeleteOrder: (orderId: string) => Saving;
}): ReactNode {
  if (!order) {
    return (
      <div
        className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start"
        aria-busy="true"
      >
        <div className="flex min-w-0 flex-1 items-start gap-4">
          <Skeleton className="size-20 shrink-0 rounded-xl" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex h-8 items-center">
              <Skeleton className="h-6 w-52 max-w-full" />
            </div>
            <div className="flex flex-wrap items-center gap-x-4 max-lg:invisible">
              {META_SKELETON_WIDTHS.map((width) => (
                <div key={width} className="flex h-8 items-center">
                  <Skeleton className={cn("h-4", width)} />
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 self-end max-lg:invisible lg:self-auto">
          <Button variant="outline" disabled>
            <HugeiconsIcon icon={FolderAddIcon} data-icon="inline-start" />
            Add to List
          </Button>
          <Button variant="outline" disabled>
            <HugeiconsIcon icon={Edit03Icon} data-icon="inline-start" />
            Edit
          </Button>
          <Button variant="outline" size="icon" disabled aria-label="Delete order">
            <HugeiconsIcon icon={Delete02Icon} />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 items-start gap-4">
        <ImageThumbnail
          images={order.images}
          title={order.title}
          fallbackIcon={<HugeiconsIcon icon={PackageIcon} className="size-7" />}
          className="animate-data-in size-20 shrink-0 rounded-xl ring-1 ring-foreground/10"
          showRemainingCount
          decorative
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h1 aria-label={order.title} className="animate-data-in">
            <InlineTextCell
              label="Order title"
              value={order.title}
              onSubmit={(title) => onEditField("title", title)}
              validate={orderTitleGiven}
              fitContent
              asTitle
            />
          </h1>
          <div className="animate-data-in flex flex-wrap items-center gap-x-4 text-sm text-muted-foreground">
            <div className="flex items-center gap-2 text-foreground">
              <SelectCell
                label="Status"
                value={order.status}
                options={ORDER_STATUSES}
                colorMap={ORDER_STATUS_COLORS}
                fitContent
                onSubmit={(status) => onEditField("status", status)}
              />
              <PaymentBadge paid={order.paid} />
              <OverdueBadge order={order} />
            </div>
            <div className="max-w-full">
              <InlineShopCell
                value={order.shop}
                onSubmit={(shop) => onEditField("shop", shop)}
                placeholder="Add shop"
                fitContent
                previewClassName="text-sm"
              />
            </div>
            <div className="text-foreground">
              <SelectCell
                label="Shipping method"
                value={order.shippingMethod}
                options={SHIPPING_METHODS}
                blank={{ value: "n/a", placeholder: "Add shipping method" }}
                fitContent
                onSubmit={(method) => onEditField("shippingMethod", method)}
              />
            </div>
            <span>
              {order.itemCount} {order.itemCount === 1 ? "item" : "items"}
            </span>
            <div className="flex items-center gap-1">
              {order.releaseDate ? "Release" : null}
              <PopoverReleaseDateCell
                label="Release Date"
                value={order.releaseDate}
                dateFormat={dateFormat}
                orderId={order.orderId}
                offerMonths
                onSubmit={(releaseDate) => onEditField("releaseDate", releaseDate)}
                placeholder="Add release date"
                triggerClassName="w-auto font-normal"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end lg:self-auto">
        <AddToListsDialog
          targets={[{ type: "order", id: order.orderId }]}
          targetTitle={order.title}
          renderTrigger={
            <Button variant="outline">
              <HugeiconsIcon icon={FolderAddIcon} data-icon="inline-start" />
              Add to List
            </Button>
          }
        />
        <OrderForm
          renderTrigger={
            <Button variant="outline">
              <HugeiconsIcon icon={Edit03Icon} data-icon="inline-start" /> Edit
            </Button>
          }
          type="edit-order"
          orderData={order}
          callbackFn={onEditOrder}
          currency={currency}
          dateFormat={dateFormat}
        />
        <ControlTooltip label="Delete order">
          <Button
            variant="outline"
            size="icon"
            aria-label="Delete order"
            disabled={isDeleting}
            onClick={() => onDeleteOrder(order.orderId)}
          >
            <HugeiconsIcon icon={Delete02Icon} />
          </Button>
        </ControlTooltip>
      </div>
    </div>
  );
}
