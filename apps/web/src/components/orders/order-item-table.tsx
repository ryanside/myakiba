import { useMemo } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button";
import { DataGridColumnCombobox } from "@/components/ui/data-grid-column-combobox";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type {
  ColumnPinningState,
  ColumnSizingState,
  RowSelectionState,
  SortingState,
  Table,
  TableOptions,
  TableState,
  VisibilityState,
} from "@tanstack/react-table";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import type { CollectionItemChange } from "@/queries/collection";
import { createOrderItemSubColumns } from "./order-item-sub-columns";
import { AddLink } from "@/components/add/add-link";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { withNewColumns } from "@/lib/column-order";
import { countOf, listSummary } from "@/lib/list-text";
import { TABLE_LAYOUTS } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { Saving } from "@/data/client";

const DEFAULT_COLUMN_ORDER = [
  "select",
  "drag",
  "title",
  "orderDate",
  "releaseDate",
  "count",
  "price",
  "status",
  "actions",
];

export const ORDER_ITEM_TABLE_LAYOUT = {
  dense: true,
  rowBorder: true,
  headerBorder: true,
  columnsPinnable: true,
  columnsResizable: true,
  columnsMovable: true,
  columnsVisibility: true,
} as const;

export type OrderItemTableProps = {
  readonly orderId: string;
  readonly selectedOrderIdByCollectionId: ReadonlyMap<string, string>;
  readonly setSelectedOrderIdByCollectionId: Dispatch<SetStateAction<Map<string, string>>>;
  readonly onEditItem: (orderId: string, change: CollectionItemChange) => Saving;
  readonly onDeleteItem: (orderId: string, itemId: string) => Saving;
};

/**
 * The columns, saved layout and selection of an Order's items. An expanded row of the Orders page
 * shows them in pages, and the Order's own page shows them all.
 */
export function useOrderItemTable({
  orderId,
  selectedOrderIdByCollectionId,
  setSelectedOrderIdByCollectionId,
  onEditItem,
  onDeleteItem,
  isArranged,
  itemIds,
  state,
  ...options
}: OrderItemTableProps &
  Pick<
    TableOptions<OrderItem>,
    "data" | "onSortingChange" | "onPaginationChange" | "manualPagination" | "pageCount"
  > & {
    /** Whether the table is inside `ArrangedRows`. */
    readonly isArranged?: boolean;
    /** The items Select all takes. It is disabled until they are known and on screen. */
    readonly itemIds: readonly string[] | undefined;
    readonly state: Partial<TableState> & { readonly sorting: SortingState };
  }) {
  const { currency, locale, dateFormat } = useUserPreferences();
  const [savedColumnOrder, setColumnOrder] = useLocalStorage<string[]>(
    TABLE_LAYOUTS.orderItems.order,
    DEFAULT_COLUMN_ORDER,
  );
  const columnOrder = useMemo(
    () => withNewColumns(savedColumnOrder, DEFAULT_COLUMN_ORDER),
    [savedColumnOrder],
  );
  const [columnSizing, setColumnSizing] = useLocalStorage<ColumnSizingState>(
    TABLE_LAYOUTS.orderItems.sizing,
    {},
  );
  const [columnPinning, setColumnPinning] = useLocalStorage<ColumnPinningState>(
    TABLE_LAYOUTS.orderItems.pinning,
    {},
  );
  const [columnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>(
    TABLE_LAYOUTS.orderItems.visibility,
    { orderDate: false },
  );
  const rowSelection = useMemo(
    () => asRowSelection(selectedOrderIdByCollectionId),
    [selectedOrderIdByCollectionId],
  );
  const columns = useMemo(
    () =>
      createOrderItemSubColumns({
        orderId,
        isArranged,
        onEditItem,
        onDeleteItem,
        currency,
        locale,
        dateFormat,
      }),
    [currency, locale, dateFormat, isArranged, onDeleteItem, onEditItem, orderId],
  );

  return useReactTable({
    ...options,
    columns,
    meta: { matchingIds: itemIds },
    state: { ...state, rowSelection, columnOrder, columnSizing, columnPinning, columnVisibility },
    columnResizeMode: "onChange",
    onRowSelectionChange: (updater) => {
      setSelectedOrderIdByCollectionId((current) => {
        const nextSelection = functionalUpdate(updater, asRowSelection(current));
        const next = new Map(current);
        for (const id of itemIds ?? []) {
          if (nextSelection[id]) next.set(id, orderId);
          else next.delete(id);
        }
        return next;
      });
    },
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnPinningChange: setColumnPinning,
    onColumnVisibilityChange: setColumnVisibility,
    manualSorting: true,
    enableMultiSort: false,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row: OrderItem) => row.id,
    enableRowSelection: true,
  });
}

const asRowSelection = (selected: ReadonlyMap<string, string>): RowSelectionState =>
  Object.fromEntries(Array.from(selected.keys(), (id) => [id, true] as const));

export function OrderItemsHeader({
  orderId,
  table,
  heading,
  sort,
}: {
  readonly orderId: string;
  readonly table: Table<OrderItem>;
  readonly heading?: ReactNode;
  readonly sort?: ReactNode;
}): React.JSX.Element {
  return (
    <div className="@container/toolbar flex items-center justify-between gap-2">
      {heading}
      <div className="ml-auto flex items-center gap-2">
        {sort}
        <DataGridColumnCombobox
          table={table}
          trigger={
            <Button variant="outline" size="sm">
              <HugeiconsIcon icon={DragDropVerticalIcon} data-icon="inline-start" strokeWidth={2} />
              Columns
            </Button>
          }
        />
        <AddLink search={{ to: `order:${orderId}` }} size="sm">
          Add
        </AddLink>
      </div>
    </div>
  );
}

export function OrderItemsFailed({ message }: { readonly message: string }): React.JSX.Element {
  return (
    <p className="animate-data-in py-3 text-center text-sm text-destructive">
      Failed to load order items: {message}
    </p>
  );
}

/** How many of an Order's items are selected. */
export function OrderItemsSelected({
  orderId,
  selectedOrderIdByCollectionId,
  total,
  listed = total,
}: Pick<OrderItemTableProps, "orderId" | "selectedOrderIdByCollectionId"> & {
  readonly total: number;
  /** Under `total` when the list is cut. */
  readonly listed?: number;
}): React.JSX.Element {
  const selected = useMemo(
    () => [...selectedOrderIdByCollectionId.values()].filter((id) => id === orderId).length,
    [selectedOrderIdByCollectionId, orderId],
  );
  if (listed < total) {
    return (
      <span className="tabular-nums">{listSummary({ selected, listed, total, noun: "item" })}</span>
    );
  }
  if (selected === 0) return <span className="sr-only">{countOf(total, "item")}</span>;
  return (
    <span className="tabular-nums">
      <span className="animate-data-in inline-block">{selected.toLocaleString("en-US")}</span> of{" "}
      <span className="animate-data-in inline-block">{total.toLocaleString("en-US")}</span> selected
    </span>
  );
}
