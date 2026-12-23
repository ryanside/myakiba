import { createContext } from "react";
import type { Dispatch, SetStateAction } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { PackageIcon } from "@hugeicons/core-free-icons";
import { RowDragHandle } from "@/components/arranged-rows";
import type { MoveToEnd } from "@/components/arranged-rows";
import { SelectionCell, SelectionCheckbox } from "@/components/cells/selection-cell";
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
import { withSelected } from "@/hooks/use-selection";

const SHIPPING_METHOD_OPTIONS = [...SHIPPING_METHODS];
const ORDER_STATUS_OPTIONS = [...ORDER_STATUSES];

export const OrderItemSelectionContext = createContext<{
  selectedOrderIdByCollectionId: ReadonlyMap<string, string>;
  setSelectedOrderIdByCollectionId: Dispatch<SetStateAction<Map<string, string>>>;
  /** Each expanded Order's page and sort of its items, kept while its row is unmounted. */
  itemsViews?: Map<string, OrderItemsView>;
} | null>(null);

const DRAG_COLUMN: ColumnDef<Order> = {
  id: "drag",
  header: () => <span className="sr-only">Reorder</span>,
  cell: ({ row }) => <RowDragHandle id={row.id} title={row.original.title} surface="cell" />,
  size: 40,
  enableSorting: false,
  enableHiding: false,
  enableResizing: false,
  meta: {
    skeleton: <Skeleton className="size-4 rounded-sm ml-1.5" />,
  },
};

interface OrdersColumnsParams {
  onEditOrder: (values: OrderChange, cascadeOptions: CascadeOptions) => Saving;
  onSetPaid: (orderId: string, paid: boolean) => Saving;
  onDeleteOrders: (orderIds: ReadonlySet<string>) => Saving;
  onEditItem: (orderId: string, change: CollectionItemChange) => Saving;
  onDeleteItem: (orderId: string, itemId: string) => Saving;
  /** Given while the Orders can be dragged. */
  onMoveToEnd?: MoveToEnd | undefined;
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
  onMoveToEnd,
  currency,
  locale,
  dateFormat,
}: OrdersColumnsParams): ColumnDef<Order>[] {
  const editOrder = editableCell(withOrderPending, (order, field, value) =>
    onEditOrder({ orderId: order.orderId, [field]: value }, cascadeToItems([field])),
  );

  return [
    {
      id: "select",
      header: ({ table }) => {
        const matchingIds = table.options.meta?.matchingIds ?? [];
        const { rowSelection } = table.getState();
        const selectedCount = matchingIds.filter((id) => rowSelection[id]).length;
        const allSelected = selectedCount > 0 && selectedCount === matchingIds.length;
        return (
          <SelectionCheckbox
            label="Select all"
            checked={allSelected}
            indeterminate={selectedCount > 0 && !allSelected}
            stopRowClick
            onCheckedChange={(value) =>
              table.setRowSelection((current) => withSelected(current, matchingIds, value))
            }
          />
        );
      },
      cell: ({ row, table }) => (
        <SelectionCell selected={row.getIsSelected()}>
          <SelectionCheckbox
            label="Select row"
            checked={row.getIsSelected()}
            stopRowClick
            onCheckedChange={(value) =>
              table.setRowSelection((current) => withSelected(current, [row.id], value))
            }
          />
        </SelectionCell>
      ),
      size: 28,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
        skeleton: <Skeleton className="size-4 rounded-xs" />,
      },
    },
    ...(onMoveToEnd ? [DRAG_COLUMN] : []),
    {
      id: "expand",
      header: () => null,
      cell: ({ row }) => <RowExpandButton row={row} />,
      size: 40,
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      meta: {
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
                <OrderItemSubDataGrid
                  orderId={row.orderId}
                  selectedOrderIdByCollectionId={itemSelection.selectedOrderIdByCollectionId}
                  setSelectedOrderIdByCollectionId={itemSelection.setSelectedOrderIdByCollectionId}
                  views={itemSelection.itemsViews}
                  onEditItem={onEditItem}
                  onDeleteItem={onDeleteItem}
                />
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
        <div className="flex items-center gap-3 pe-4">
          <RecordLink
            record={{ kind: "order", id: order.orderId }}
            aria-label={`View ${order.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <ImageThumbnail
              images={order.images}
              title={order.title}
              fallbackIcon={<HugeiconsIcon icon={PackageIcon} className="size-4" />}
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
            className="shrink-0 rounded-sm p-0.5 text-muted-foreground opacity-0 transition-opacity group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
            aria-label={`View ${order.title}`}
            onClick={(e) => e.stopPropagation()}
          >
            <HugeiconsIcon icon={NavigateIcon} className="size-3.5" strokeWidth={2} />
          </RecordLink>
        </div>
      )),
      enableSorting: true,
      enableHiding: false,
      enableResizing: true,
      size: 224,
      meta: {
        headerTitle: "Order",
        skeleton: <Skeleton className="h-6 my-1" />,
      },
    },
    {
      accessorKey: "shop",
      id: "shop",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("shop", (order, edit) => <InlineShopCell value={order.shop} {...edit} />),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 140,
      meta: {
        headerTitle: "Shop",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "shippingMethod",
      id: "shippingMethod",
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
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 115,
      meta: {
        headerTitle: "Shipping",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "releaseDate",
      id: "releaseDate",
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
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 95,
      meta: {
        headerTitle: "Release",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "orderDate",
      id: "orderDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("orderDate", (order, edit) => (
        <PopoverDatePickerCell value={order.orderDate} dateFormat={dateFormat} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 108,
      meta: {
        headerTitle: "Order Date",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "paymentDate",
      id: "paymentDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("paymentDate", (order, edit) => (
        <PopoverDatePickerCell value={order.paymentDate} dateFormat={dateFormat} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 108,
      meta: {
        headerTitle: "Payment Date",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "shippingDate",
      id: "shippingDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("shippingDate", (order, edit) => (
        <PopoverDatePickerCell value={order.shippingDate} dateFormat={dateFormat} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 108,
      meta: {
        headerTitle: "Shipping Date",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "collectionDate",
      id: "collectionDate",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("collectionDate", (order, edit) => (
        <PopoverDatePickerCell value={order.collectionDate} dateFormat={dateFormat} {...edit} />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 108,
      meta: {
        headerTitle: "Collection Date",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "itemCount",
      id: "itemCount",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: ({ row }) => <OrderItemCountCell row={row} />,
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 88,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Items",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "total",
      id: "total",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: withOrderPending(({ row }, isPending) => {
        const order = row.original;
        const inputs = [
          {
            title: "Shipping",
            name: "shippingFee",
            type: "currency" as const,
            value: order.shippingFee,
          },
          {
            title: "Taxes",
            name: "taxes",
            type: "currency" as const,
            value: order.taxes,
          },
          {
            title: "Duties",
            name: "duties",
            type: "currency" as const,
            value: order.duties,
          },
          {
            title: "Tariffs",
            name: "tariffs",
            type: "currency" as const,
            value: order.tariffs,
          },
          {
            title: "Miscellaneous",
            name: "miscFees",
            type: "currency" as const,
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
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 112,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Total",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "shippingFee",
      accessorFn: (row) => Number(row.shippingFee),
      id: "shippingFee",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("shippingFee", (order, edit) => (
        <InlineCurrencyCell
          label="Shipping fee"
          value={order.shippingFee}
          currency={currency}
          locale={locale}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 90,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Shipping Fee",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "taxes",
      accessorFn: (row) => Number(row.taxes),
      id: "taxes",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("taxes", (order, edit) => (
        <InlineCurrencyCell
          label="Taxes"
          value={order.taxes}
          currency={currency}
          locale={locale}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 90,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Taxes",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "duties",
      accessorFn: (row) => Number(row.duties),
      id: "duties",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("duties", (order, edit) => (
        <InlineCurrencyCell
          label="Duties"
          value={order.duties}
          currency={currency}
          locale={locale}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 90,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Duties",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "tariffs",
      accessorFn: (row) => Number(row.tariffs),
      id: "tariffs",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("tariffs", (order, edit) => (
        <InlineCurrencyCell
          label="Tariffs"
          value={order.tariffs}
          currency={currency}
          locale={locale}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 90,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Tariffs",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "miscFees",
      accessorFn: (row) => Number(row.miscFees),
      id: "miscFees",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editOrder("miscFees", (order, edit) => (
        <InlineCurrencyCell
          label="Other fees"
          value={order.miscFees}
          currency={currency}
          locale={locale}
          {...edit}
        />
      )),
      enableSorting: true,
      enableHiding: true,
      enableResizing: true,
      size: 90,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Misc Fees",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "status",
      id: "status",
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
      accessorKey: "paid",
      id: "paid",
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
      enableHiding: true,
      enableResizing: true,
      size: 56,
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
            onMoveToEnd={onMoveToEnd}
            currency={currency}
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
