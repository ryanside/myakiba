import type { ReactNode } from "react";
import { TrashIcon } from "@/components/icons/trash-icon";
import { PencilIcon } from "@/components/icons/pencil-icon";
import { FolderPlusIcon } from "@/components/icons/folder-plus-icon";
import { PackageIcon } from "@/components/icons/package-icon";
import type { Order } from "@myakiba/contracts/orders/types";
import type { DateFormat, Currency } from "@myakiba/contracts/shared/types";
import { Button } from "@/components/ui/button";
import { ControlTooltip } from "@/components/ui/control-tooltip";
import { OrderForm } from "@/components/orders/order-form";
import { InlineNotesCell } from "@/components/cells/inline-notes-cell";
import { InlineTextCell } from "@/components/cells/inline-text-cell";
import { orderTitleGiven } from "@/lib/orders";
import type { EditOrderField } from "@/lib/orders";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import { ImageThumbnail } from "@/components/ui/image-thumbnail";
import { Skeleton } from "@/components/ui/skeleton";
import { AddToListsDialog } from "@/components/lists/add-to-lists-dialog";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";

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
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-8 items-center">
              <Skeleton className="h-6 w-52 max-w-full" />
            </div>
            <div className="flex h-7 items-center max-lg:invisible">
              <Skeleton className="h-4 w-40" />
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 self-end max-lg:invisible lg:self-auto">
          <Button variant="outline" disabled>
            <FolderPlusIcon data-icon="inline-start" />
            Add to List
          </Button>
          <Button variant="outline" disabled>
            <PencilIcon data-icon="inline-start" />
            Edit
          </Button>
          <Button variant="outline" size="icon" disabled aria-label="Delete order">
            <TrashIcon />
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
          fallbackIcon={<PackageIcon className="size-7" />}
          className="animate-data-in size-20 shrink-0 rounded-xl ring-1 ring-foreground/10"
          showRemainingCount
          decorative
        />
        <div className="flex min-w-0 flex-1 flex-col">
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
          <div className="animate-data-in max-w-prose">
            <InlineNotesCell
              value={order.notes}
              onSubmit={(notes) => onEditField("notes", notes)}
              previewClassName="min-h-7 py-[3px] leading-5 text-muted-foreground *:line-clamp-2"
            />
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 self-end lg:self-auto">
        <AddToListsDialog
          targets={[{ type: "order", id: order.orderId }]}
          targetTitle={order.title}
          renderTrigger={
            <Button variant="outline">
              <FolderPlusIcon data-icon="inline-start" />
              Add to List
            </Button>
          }
        />
        <OrderForm
          renderTrigger={
            <Button variant="outline">
              <PencilIcon data-icon="inline-start" /> Edit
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
            <TrashIcon />
          </Button>
        </ControlTooltip>
      </div>
    </div>
  );
}
