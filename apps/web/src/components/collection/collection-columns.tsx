import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import Edit03Icon from "@hugeicons/core-free-icons/Edit03Icon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import MoreHorizontalIcon from "@hugeicons/core-free-icons/MoreHorizontalIcon";
import { ItemTitleCell } from "@/components/cells/item-title-cell";
import { dragColumn } from "@/components/data-table/drag-column";
import { selectColumn } from "@/components/data-table/select-column";
import { Button } from "@/components/ui/button";
import { InlineShopCell } from "@/components/vocabulary-fields";
import { EmptyValue } from "@/components/cells/empty-value";
import { DataGridColumnHeader } from "@/components/reui/data-grid/data-grid-column-header";
import { cn } from "@/lib/utils";
import type { ColumnDef } from "@tanstack/react-table";
import { CollectionItemActions } from "./collection-item-controls";
import type { CollectionItemHandlers } from "./collection-item-controls";
import { withCollectionPending } from "./collection-pending-context";
import { editableCell } from "@/components/data-table/row-pending";
import { InlineCurrencyCell } from "../cells/inline-currency-cell";
import { PopoverRatingCell } from "../cells/popover-rating-cell";
import { PopoverDatePickerCell } from "../cells/popover-date-picker-cell";
import { InlineCountCell } from "../cells/inline-count-cell";
import { InlineReleaseCell } from "../cells/inline-release-cell";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import { CategoryLabel } from "@/components/media-tile";
import { Skeleton } from "../ui/skeleton";
import { NO_SCALE } from "@myakiba/contracts/shared/scale";
import { NUMERIC_COLUMN_META } from "@/components/reui/data-grid/data-grid";
import { RecordLink } from "@/components/record-link";

const DRAG_COLUMN = dragColumn(({ itemTitle }: CollectionItem) => itemTitle);

function CollectionActionsCell({
  isPending,
  ...actions
}: CollectionItemHandlers & {
  readonly item: CollectionItem;
  readonly isPending: boolean;
}): React.JSX.Element {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <div className="flex items-center justify-end gap-0.5">
      <CollectionItemActions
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
            <span className="sr-only">Edit item</span>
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

export function createCollectionColumns({
  locale,
  ...handlers
}: CollectionItemHandlers & { readonly locale: string }): ColumnDef<CollectionItem>[] {
  const { onEditCollectionItem, currency, dateFormat } = handlers;
  const editItem = editableCell(withCollectionPending, (item, field, value) =>
    onEditCollectionItem({ id: item.id, [field]: value }),
  );

  const dateColumn = (
    field: "orderDate" | "paymentDate" | "shippingDate" | "collectionDate",
    headerTitle: string,
    size = 108,
  ): ColumnDef<CollectionItem> => ({
    accessorKey: field,
    header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
    cell: editItem(field, (item, edit) => (
      <PopoverDatePickerCell value={item[field]} dateFormat={dateFormat} {...edit} />
    )),
    size,
    meta: { headerTitle, skeleton: <Skeleton className="h-6" /> },
  });

  return [
    selectColumn(),
    DRAG_COLUMN,
    {
      accessorKey: "itemTitle",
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
            <CategoryLabel category={item.itemCategory} />
          </ItemTitleCell>
        );
      },
      size: 280,
      meta: {
        headerTitle: "Item",
        skeleton: <Skeleton className="h-6 my-1.5 w-2/3" />,
      },
    },
    {
      accessorKey: "itemScale",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: (info) => {
        const scale = info.getValue() as string | null;
        return scale && scale !== NO_SCALE ? scale : <EmptyValue />;
      },
      size: 72,
      meta: {
        headerTitle: "Scale",
        skeleton: <Skeleton className="h-6 w-1/2" />,
      },
    },
    {
      accessorKey: "count",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("count", (item, edit) => (
        <InlineCountCell label="Count" value={item.count} {...edit} />
      )),
      size: 88,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Count",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "score",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("score", (item, edit) => <PopoverRatingCell value={item.score} {...edit} />),
      size: 88,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Score",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "shop",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: editItem("shop", (item, edit) => (
        <InlineShopCell value={item.shop} {...edit} previewClassName="text-sm" />
      )),
      size: 144,
      meta: {
        headerTitle: "Shop",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "orderTitle",
      header: ({ column }) => <DataGridColumnHeader visibility={true} column={column} />,
      cell: ({ row }) => {
        const { orderId, orderTitle } = row.original;
        return orderId !== null && orderTitle !== null ? (
          <RecordLink
            record={{ kind: "order", id: orderId }}
            title={orderTitle}
            className="block w-fit max-w-full truncate hover:underline"
          >
            {orderTitle}
          </RecordLink>
        ) : (
          <EmptyValue />
        );
      },
      enableSorting: false,
      size: 140,
      meta: {
        headerTitle: "Order",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    {
      accessorKey: "price",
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
      size: 100,
      meta: {
        ...NUMERIC_COLUMN_META,
        headerTitle: "Price",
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
      size: 136,
      meta: {
        headerTitle: "Release",
        skeleton: <Skeleton className="h-6" />,
      },
    },
    dateColumn("orderDate", "Order Date"),
    dateColumn("paymentDate", "Payment Date"),
    dateColumn("shippingDate", "Shipping Date"),
    dateColumn("collectionDate", "Collected", 104),
    {
      id: "actions",
      header: () => null,
      cell: withCollectionPending(({ row }, isPending) => {
        const item = row.original;
        return <CollectionActionsCell item={item} isPending={isPending} {...handlers} />;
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
