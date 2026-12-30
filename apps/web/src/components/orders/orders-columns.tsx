import { createContext } from "react";
import type { Dispatch, SetStateAction } from "react";
import { PackageIcon } from "@/components/icons/package-icon";
import { FixedRows } from "@/components/arranged-rows";
import { dragColumn } from "@/components/data-table/drag-column";
import { selectColumn } from "@/components/data-table/select-column";
import { RecordLink } from "@/components/record-link";
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header";
import type { ColumnDef } from "@tanstack/react-table";
import type { CascadeOptions } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { OrderItemSubDataGrid } from "./order-item-sub-data-grid";
import type { OrderItemsView } from "./order-item-sub-data-grid";
import { PopoverMultiInputCell } from "../cells/popover-multi-input-cell";
import { SelectCell } from "../cells/select-cell";
import { InlineTextCell } from "../cells/inline-text-cell";
import { InlineShopCell } from "@/components/vocabulary-fields";
import { InlineCurrencyCell } from "../cells/inline-currency-cell";
import { PopoverDatePickerCell } from "../cells/popover-date-picker-cell";
import { PopoverReleaseDateCell } from "../cells/popover-release-date-cell";
import type { CollectionItemChange } from "@/queries/collection";
import { SHIPPING_METHODS, ORDER_STATUSES } from "@myakiba/contracts/shared/constants";
import { ORDER_STATUS_COLORS, orderTitleGiven } from "@/lib/orders";
import type {
  Currency,
  ShippingMethod,
  OrderStatus,
  DateFormat,
} from "@myakiba/contracts/shared/types";
import { Skeleton } from "../ui/skeleton";
import { ImageThumbnail } from "../ui/image-thumbnail";
import type { Saving } from "@/data/client";
import type { OrderChange } from "@/queries/orders";
import { RowExpandButton } from "@/components/data-table/row-expand-button";
import { NUMERIC_COLUMN_META } from "@/components/reui/data-grid/data-grid";
import { OrderActionsCell, OrderItemCountCell } from "./order-row-cells";
import { withOrderPending } from "./order-pending-context";
import { PaidCheckbox } from "./payment";
import { editableCell } from "@/components/data-table/row-pending";
import { NavigateIcon } from "@/lib/icons";
import { cascadeToItems } from "@/lib/order-cascade";

const SHIPPING_METHOD_OPTIONS = [...SHIPPING_METHODS];
const ORDER_STATUS_OPTIONS = [...ORDER_STATUSES];

export const OrderItemSelectionContext = createContext<{
  selectedOrderIdByCollectionId: ReadonlyMap<string, string>;
  setSelectedOrderIdByCollectionId: Dispatch<SetStateAction<Map<string, string>>>;
  itemsViews?: Map<string, OrderItemsView>;
} | null>(null);

const DRAG_COLUMN = dragColumn(({ title }: Order) => title);
const COMPACT_DRAG_COLUMN = { ...DRAG_COLUMN, size: 36 };

/** Compact cells have 4 px less padding before the drag handle, so its column needs 4 px less. */
export const compactOrdersColumns = (columns: ColumnDef<Order>[]): ColumnDef<Order>[] =>
  columns.map((column) => (column === DRAG_COLUMN ? COMPACT_DRAG_COLUMN : column));

interface OrdersColumnsParams {
  onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  onSetPaid: (orderId: string, paid: boolean) => Saving;
  onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  onEditItem: (orderId: string, change: CollectionItemChange) => Saving;
  onDeleteItem: (orderId: string, itemId: string) => Saving;
  currency: Currency;
  locale: string;
  dateFormat: DateFormat;
}

export function createOrdersColumns({
  onEditOrder,
  onSetPaid,
  onDeleteOrders,
  onEditItem,
  onDeleteItem,
  currency,
  locale,
  dateFormat,
}: OrdersColumnsParams): ColumnDef<Order>[] {
  const editOrder = editableCell(withOrderPending, (order, field, value) =>
    onEditOrder({ orderId: order.orderId, [field]: value }, cascadeToItems([field])),
  );

  const dateColumn = (
    field: "orderDate" | "paymentDate" | "shippingDate" | "collectionDate",
    headerTitle: string,
  ): ColumnDef<Order> => ({
    accessorKey: field,
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: editOrder(field, (order, edit) => (
      <PopoverDatePickerCell value={order[field]} dateFormat={dateFormat} {...edit} />
    )),
    size: 108,
    meta: { headerTitle, skeleton: <Skeleton className="h-6" /> },
  });

  const feeColumn = (
    field: "shippingFee" | "taxes" | "duties" | "tariffs" | "miscFees",
    label: string,
    headerTitle = label,
  ): ColumnDef<Order> => ({
    accessorKey: field,
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: editOrder(field, (order, edit) => (
      <InlineCurrencyCell
        label={label}
        value={order[field]}
        currency={currency}
        locale={locale}
        {...edit}
      />
    )),
    size: 90,
    meta: { ...NUMERIC_COLUMN_META, headerTitle, skeleton: <Skeleton className="h-6" /> },
  });

  return [
    selectColumn({ size: 28, skeleton: <Skeleton className="size-4 rounded-xs" /> }),
    DRAG_COLUMN,
    {
      id: "expand",
      header: () => null,
      cell: ({ row }) => <RowExpandButton row={row} />,
      size: 28,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
        cellClassName: "px-0",
        skeleton: <Skeleton className="size-4 rounded-sm ml-1.5" />,
        expandedContent: (row) => (
          <OrderItemSelectionContext.Consumer>
            {(itemSelection) => {
              if (!itemSelection) {
                throw new Error(
                  "Order item grids must be rendered within OrderItemSelectionContext",
                );
              }

              return (
                <FixedRows>
                  <OrderItemSubDataGrid
                    orderId={row.orderId}
                    itemCount={row.itemCount}
                    selectedOrderIdByCollectionId={itemSelection.selectedOrderIdByCollectionId}
                    setSelectedOrderIdByCollectionId={
                      itemSelection.setSelectedOrderIdByCollectionId
                    }
                    views={itemSelection.itemsViews}
                    onEditItem={onEditItem}
                    onDeleteItem={onDeleteItem}
                  />
                </FixedRows>
              );
            }}
          </OrderItemSelectionContext.Consumer>
        ),
      },
    },
    {
      accessorKey: "title",
      id: "title",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("title", (order, edit) => (
        <div className="flex items-center gap-3 pe-1">
          <RecordLink
            record={{ kind: "order", id: order.orderId }}
            aria-label={`View ${order.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <ImageThumbnail
              images={order.images}
              title={order.title}
              fallbackIcon={<PackageIcon className="size-4" />}
              className="size-8 shrink-0 rounded-md"
              showRemainingCount
            />
          </RecordLink>
          <div className="min-w-0 flex-1">
            <InlineTextCell
              label="Order title"
              value={order.title}
              {...edit}
              validate={orderTitleGiven}
              previewClassName="text-sm font-medium"
            />
          </div>
          <RecordLink
            record={{ kind: "order", id: order.orderId }}
            className="relative shrink-0 rounded-sm p-0.5 text-muted-foreground transition-opacity after:absolute after:-inset-1 hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring pointer-fine:opacity-0 pointer-fine:group-hover/row:opacity-100 pointer-fine:focus-visible:opacity-100"
            aria-label={`View ${order.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <NavigateIcon className="size-3.5" />
          </RecordLink>
        </div>
      )),
      enableHiding: false,
      size: 212,
      meta: {
        headerTitle: "Order",
        skeleton: <Skeleton className="h-6 my-1" />,
      },
    },
    {
      accessorKey: "shop",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("shop", (order, edit) => <InlineShopCell value={order.shop} {...edit} />),
      size: 132,
      meta: {
        headerTitle: "Shop",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "shippingMethod",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("shippingMethod", (order, { disabled, onSubmit }) => (
        <div className="space-y-px">
          <SelectCell
            label="Shipping method"
            value={order.shippingMethod}
            options={SHIPPING_METHOD_OPTIONS}
            disabled={disabled}
            onSubmit={(value) => onSubmit(value as ShippingMethod)}
          />
        </div>
      )),
      size: 115,
      meta: {
        headerTitle: "Shipping",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "releaseDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("releaseDate", (order, edit) => (
        <PopoverReleaseDateCell
          value={order.releaseDate}
          dateFormat={dateFormat}
          orderId={order.orderId}
          offerMonths
          {...edit}
        />
      )),
      size: 95,
      meta: {
        headerTitle: "Release",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    dateColumn("orderDate", "Order Date"),
    dateColumn("paymentDate", "Payment Date"),
    dateColumn("shippingDate", "Shipping Date"),
    dateColumn("collectionDate", "Collection Date"),
    {
      accessorKey: "itemCount",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: ({ row }) => <OrderItemCountCell row={row} />,
      size: 88,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Items",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "total",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: withOrderPending(({ row }, isPending) => {
        const order = row.original;
        const inputs = [
          {
            title: "Shipping",
            name: "shippingFee",
            value: order.shippingFee,
          },
          {
            title: "Taxes",
            name: "taxes",
            value: order.taxes,
          },
          {
            title: "Duties",
            name: "duties",
            value: order.duties,
          },
          {
            title: "Tariffs",
            name: "tariffs",
            value: order.tariffs,
          },
          {
            title: "Miscellaneous",
            name: "miscFees",
            value: order.miscFees,
          },
        ];
        return (
          <PopoverMultiInputCell
            inputs={inputs}
            title="Fees & Charges"
            description="Expand order to edit item prices"
            totalAmount={order.total}
            currency={currency}
            locale={locale}
            disabled={isPending}
            onSubmit={async (newValues) => {
              return onEditOrder(
                { orderId: order.orderId, ...newValues },
                cascadeToItems(Object.keys(newValues)),
              );
            }}
          />
        );
      }),
      size: 112,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Total",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    feeColumn("shippingFee", "Shipping fee", "Shipping Fee"),
    feeColumn("taxes", "Taxes"),
    feeColumn("duties", "Duties"),
    feeColumn("tariffs", "Tariffs"),
    feeColumn("miscFees", "Other fees", "Misc Fees"),
    {
      accessorKey: "status",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("status", (order, { disabled, onSubmit }) => (
        <SelectCell
          label="Status"
          value={order.status}
          options={ORDER_STATUS_OPTIONS}
          colorMap={ORDER_STATUS_COLORS}
          disabled={disabled}
          onSubmit={(value) => onSubmit(value as OrderStatus)}
        />
      )),
      size: 130,
      meta: {
        headerTitle: "Status",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "paid",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: withOrderPending(({ row: { original: order } }, isPending) => (
        <PaidCheckbox
          label={`${order.title} paid`}
          paid={order.paid}
          disabled={isPending}
          onPaidChange={(paid) => onSetPaid(order.orderId, paid)}
        />
      )),
      enableSorting: false,
      size: 54,
      meta: {
        headerTitle: "Paid",
        skeleton: <Skeleton className="size-4" />,
      },
    },
    {
      id: "actions",
      header: () => null,
      cell: withOrderPending(({ row }, isPending) => {
        const order = row.original;
        return (
          <OrderActionsCell
            order={order}
            isPending={isPending}
            onEditOrder={onEditOrder}
            onDeleteOrders={onDeleteOrders}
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
