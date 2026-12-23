import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Delete02Icon,
  Edit03Icon,
  Loading03Icon,
  MoreHorizontalIcon,
  ViewIcon,
} from "@hugeicons/core-free-icons";
import { ItemTitleCell } from "@/components/cells/item-title-cell";
import { SelectionCell, SelectionCheckbox } from "@/components/cells/selection-cell";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { WriteConfirmDialog } from "@/components/write-confirm-dialog";
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header";
import { cn } from "@/lib/utils";
import type { Currency, DateFormat, OrderStatus } from "@myakiba/contracts/shared/types";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import type { CollectionItemChange } from "@/queries/collection";
import { OpenOnMfcMenuItem } from "@/components/open-on-mfc-menu-item";
import CollectionItemForm from "../collection/collection-item-form";
import { PopoverDatePickerCell } from "../cells/popover-date-picker-cell";
import { InlineCountCell } from "../cells/inline-count-cell";
import { SelectCell } from "../cells/select-cell";
import { InlineCurrencyCell } from "../cells/inline-currency-cell";
import { InlineReleaseCell } from "../cells/inline-release-cell";
import { withOrderItemPending } from "./order-pending-context";
import { cellHoldingItsEdit } from "@/components/data-table/row-pending";
import type { ColumnDef } from "@tanstack/react-table";
import { ORDER_STATUSES } from "@myakiba/contracts/shared/constants";
import { ORDER_STATUS_COLORS } from "@/lib/orders";
import { CategoryLabel } from "@/components/media-tile";
import { Skeleton } from "@/components/ui/skeleton";
import { NUMERIC_COLUMN_META } from "@/components/reui/data-grid/data-grid";
import type { Saving } from "@/data/client";
import { RecordLink } from "@/components/record-link";

interface OrderItemSubColumnsParams {
  orderId: string;
  onEditItem: (orderId: string, change: CollectionItemChange) => Saving;
  onDeleteItem: (orderId: string, itemId: string) => Saving;
  currency: Currency;
  locale: string;
  dateFormat: DateFormat;
}

function OrderItemActionsCell({
  item,
  isPending,
  orderId,
  onEditItem,
  onDeleteItem,
  currency,
  dateFormat,
}: Pick<
  OrderItemSubColumnsParams,
  "orderId" | "onEditItem" | "onDeleteItem" | "currency" | "dateFormat"
> & {
  readonly item: OrderItem;
  readonly isPending: boolean;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);

  return (
    <>
      <div className="flex items-center justify-end gap-0.5">
        <CollectionItemForm
          renderTrigger={
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={isPending}
              className="text-muted-foreground"
            >
              <HugeiconsIcon icon={Edit03Icon} />
              <span className="sr-only">Edit item</span>
            </Button>
          }
          itemData={item}
          callbackFn={(change) => onEditItem(orderId, change)}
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
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  setMenuOpen(false);
                  setDeleteOpen(true);
                }}
              >
                <HugeiconsIcon icon={Delete02Icon} />
                Remove item
              </DropdownMenuItem>
            </DropdownMenuContent>
          ) : null}
        </DropdownMenu>
      </div>
      <WriteConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Remove item?"
        description="This will remove this item from the order."
        confirmLabel="Remove"
        onConfirm={() => onDeleteItem(orderId, item.id)}
      />
    </>
  );
}

export function createOrderItemSubColumns({
  orderId,
  onEditItem,
  onDeleteItem,
  currency,
  locale,
  dateFormat,
}: OrderItemSubColumnsParams): ColumnDef<OrderItem>[] {
  const editItem = cellHoldingItsEdit(withOrderItemPending, (item, field, value) =>
    onEditItem(orderId, { id: item.id, [field]: value }),
  );

  return [
    {
      id: "select",
      header: ({ table }) => (
        <SelectionCheckbox
          label="Select all"
          checked={table.getIsAllPageRowsSelected()}
          indeterminate={table.getIsSomePageRowsSelected() && !table.getIsAllPageRowsSelected()}
          stopRowClick
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(value)}
        />
      ),
      cell: ({ row }) => (
        <SelectionCell selected={row.getIsSelected()}>
          <SelectionCheckbox
            label="Select row"
            checked={row.getIsSelected()}
            stopRowClick
            onCheckedChange={(value) => row.toggleSelected(value)}
          />
        </SelectionCell>
      ),
      size: 32,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
        skeleton: <Skeleton className="size-5 rounded-xs" />,
      },
    },
    {
      accessorKey: "title",
      accessorFn: (row) => row.itemTitle,
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: ({ row }) => {
        const item = row.original;
        return (
          <ItemTitleCell
            itemId={item.itemId}
            title={item.itemTitle}
            externalId={item.itemExternalId}
            image={item.itemImage}
          >
            {item.itemCategory ? <CategoryLabel category={item.itemCategory} /> : null}
          </ItemTitleCell>
        );
      },
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 300,
      meta: {
        headerTitle: "Item",
        skeleton: (
          <div className="flex items-center gap-3">
            <Skeleton className="size-8 rounded-md" />
            <div className="space-y-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3.5 w-16" />
            </div>
          </div>
        ),
      },
    },
    {
      accessorKey: "orderDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("orderDate", (item, edit) => (
        <PopoverDatePickerCell value={item.orderDate} dateFormat={dateFormat} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 100,
      meta: {
        headerTitle: "Order Date",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "releaseDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("releaseId", (item, edit) => (
        <InlineReleaseCell
          releaseId={item.releaseId}
          itemId={item.itemId}
          fallback={{
            releaseDate: item.releaseDate,
            releaseType: item.releaseType,
            releasePrice: item.releasePrice,
            releaseCurrency: item.releaseCurrency,
            releaseBarcode: item.releaseBarcode,
          }}
          currency={currency}
          dateFormat={dateFormat}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 136,
      meta: {
        headerTitle: "Release",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "count",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("count", (item, edit) => (
        <InlineCountCell label="Count" value={item.count} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 88,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Count",
        skeleton: <Skeleton className="h-6 w-10" />,
      },
    },
    {
      accessorKey: "status",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("status", (item, { disabled, onSubmit }) => (
        <SelectCell
          label="Status"
          value={item.status}
          options={[...ORDER_STATUSES]}
          colorMap={ORDER_STATUS_COLORS}
          disabled={disabled}
          onSubmit={(value) => onSubmit(value as OrderStatus)}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 136,
      meta: {
        headerTitle: "Status",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "price",
      accessorFn: (row) => Number(row.price),
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("price", (item, edit) => (
        <InlineCurrencyCell
          label="Price"
          value={item.price}
          currency={currency}
          locale={locale}
          {...edit}
          zeroAsEmpty
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 95,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Price",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      id: "actions",
      header: () => null,
      cell: withOrderItemPending(({ row }, isPending) => {
        const item = row.original;
        return (
          <OrderItemActionsCell
            item={item}
            isPending={isPending}
            orderId={orderId}
            onEditItem={onEditItem}
            onDeleteItem={onDeleteItem}
            currency={currency}
            dateFormat={dateFormat}
          />
        );
      }),
      size: 72,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
        skeleton: <Skeleton className="h-4 w-1/2" />,
      },
    },
  ];
}
