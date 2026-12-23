import { useEffect, useMemo, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination";
import { DataGridExpandedPanel, DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { DataGridColumnCombobox } from "@/components/ui/data-grid-column-combobox";
import { getCoreRowModel, useReactTable, functionalUpdate } from "@tanstack/react-table";
import type {
  ColumnPinningState,
  ColumnSizingState,
  PaginationState,
  RowSelectionState,
  SortingState,
  VisibilityState,
} from "@tanstack/react-table";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import { createOrderItemSubColumns } from "./order-item-sub-columns";
import { AddLink } from "@/components/add/add-link";
import { useRead } from "@/data/client";
import { ORDER_ITEM_PAGE_SIZE, orderItemsInput, orders } from "@/data/resources/orders";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { withNewColumns } from "@/lib/column-order";
import { TABLE_LAYOUTS } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { Saving } from "@/data/client";
import { shownMessageOf } from "@/data/api";

const DEFAULT_COLUMN_ORDER = [
  "select",
  "title",
  "orderDate",
  "releaseDate",
  "count",
  "price",
  "status",
  "actions",
];

export type OrderItemsView = {
  readonly sorting: SortingState;
  readonly pagination: PaginationState;
};

export function OrderItemSubDataGrid({
  orderId,
  selectedOrderIdByCollectionId,
  setSelectedOrderIdByCollectionId,
  views,
  onEditItem,
  onDeleteItem,
  heading,
  wrapped = true,
  isLoading = false,
}: {
  orderId: string;
  selectedOrderIdByCollectionId: ReadonlyMap<string, string>;
  setSelectedOrderIdByCollectionId: Dispatch<SetStateAction<Map<string, string>>>;
  /** Where the page and sort are kept by Order, so they survive an unmount. */
  views?: Map<string, OrderItemsView>;
  onEditItem: (values: CollectionItemFormValues) => Saving;
  onDeleteItem: (orderId: string, itemId: string) => Saving;
  heading?: ReactNode;
  wrapped?: boolean;
  isLoading?: boolean;
}) {
  const { currency, locale, dateFormat } = useUserPreferences();

  const [sorting, setSorting] = useState<SortingState>(() => views?.get(orderId)?.sorting ?? []);
  const [pagination, setPagination] = useState<PaginationState>(
    () => views?.get(orderId)?.pagination ?? { pageIndex: 0, pageSize: ORDER_ITEM_PAGE_SIZE },
  );
  useEffect(() => {
    views?.set(orderId, { sorting, pagination });
  }, [views, orderId, sorting, pagination]);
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

  const {
    data: itemsData,
    isPending,
    isError,
    error,
  } = useRead(orders.items, orderItemsInput(orderId, pagination, sorting[0]), {
    enabled: !isLoading,
  });

  const items = itemsData?.items ?? [];
  const totalCount = itemsData?.totalCount ?? 0;
  const isGridLoading = isPending || isLoading;
  const itemSelection = useMemo<RowSelectionState>(
    () =>
      Object.fromEntries(
        Array.from(selectedOrderIdByCollectionId.keys(), (id) => [id, true] as const),
      ),
    [selectedOrderIdByCollectionId],
  );

  const selectedCount = useMemo(
    () => [...selectedOrderIdByCollectionId.values()].filter((id) => id === orderId).length,
    [selectedOrderIdByCollectionId, orderId],
  );

  const columns = useMemo(
    () =>
      createOrderItemSubColumns({
        orderId,
        onEditItem,
        onDeleteItem,
        currency,
        locale,
        dateFormat,
      }),
    [currency, locale, dateFormat, onDeleteItem, onEditItem, orderId],
  );

  const subTable = useReactTable({
    data: items as OrderItem[],
    columns,
    pageCount: Math.max(1, Math.ceil(totalCount / pagination.pageSize)),
    state: {
      sorting,
      pagination,
      rowSelection: itemSelection,
      columnOrder,
      columnSizing,
      columnPinning,
      columnVisibility,
    },
    columnResizeMode: "onChange",
    onSortingChange: (updater) => {
      setSorting(updater);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    onRowSelectionChange: (updater) => {
      setSelectedOrderIdByCollectionId((current) => {
        const currentSelection = Object.fromEntries(
          Array.from(current.keys(), (id) => [id, true] as const),
        );
        const nextSelection = functionalUpdate(updater, currentSelection);
        const next = new Map(current);

        for (const item of items) {
          if (nextSelection[item.id]) next.set(item.id, orderId);
          else next.delete(item.id);
        }

        return next;
      });
    },
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnPinningChange: setColumnPinning,
    onColumnVisibilityChange: setColumnVisibility,
    manualPagination: true,
    manualSorting: true,
    enableMultiSort: false,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row: OrderItem) => row.id,
    enableRowSelection: true,
  });

  const grid =
    isError && !isLoading ? (
      <p className="animate-data-in py-3 text-center text-sm text-destructive">
        Failed to load order items: {shownMessageOf(error)}
      </p>
    ) : (
      <DataGrid
        table={subTable}
        recordCount={totalCount}
        isLoading={isGridLoading}
        loadingMode="skeleton"
        skeletonRowCount={1}
        tableLayout={{
          dense: true,
          rowBorder: true,
          headerBorder: true,
          columnsPinnable: true,
          columnsResizable: true,
          columnsMovable: true,
          columnsVisibility: true,
        }}
      >
        <div className="w-full space-y-2.5 overflow-x-auto">
          <DataGridContainer className={wrapped ? "bg-card" : undefined}>
            <ScrollArea>
              <DataGridTable />
            </ScrollArea>
          </DataGridContainer>
          <div className="flex items-center justify-between">
            <div className="flex-1 text-sm text-muted-foreground">
              {isGridLoading ? (
                <span className="flex items-center gap-1">
                  <Skeleton className="size-4" /> of <Skeleton className="h-4 w-5" /> item(s)
                  selected
                </span>
              ) : (
                <SelectionSummary selected={selectedCount} total={totalCount} />
              )}
            </div>
            <DataGridPagination className="pb-1.5" />
          </div>
        </div>
      </DataGrid>
    );

  const content = (
    <>
      <div className="flex items-center justify-between gap-2">
        {heading}
        <div className="ml-auto flex items-center gap-2">
          <DataGridColumnCombobox
            table={subTable}
            trigger={
              <Button variant="outline" size="sm">
                <HugeiconsIcon
                  icon={DragDropVerticalIcon}
                  data-icon="inline-start"
                  strokeWidth={2}
                />
                Columns
              </Button>
            }
          />
          <AddLink search={{ to: `order:${orderId}` }} size="sm">
            Add
          </AddLink>
        </div>
      </div>
      {grid}
    </>
  );

  if (!wrapped) return content;

  return <DataGridExpandedPanel>{content}</DataGridExpandedPanel>;
}

function SelectionSummary({
  selected,
  total,
}: {
  readonly selected: number;
  readonly total: number;
}): React.JSX.Element {
  if (selected === 0)
    return (
      <span className="sr-only">
        {total} {total === 1 ? "item" : "items"}
      </span>
    );
  return (
    <span className="tabular-nums">
      <span className="animate-data-in inline-block">{selected}</span> of{" "}
      <span className="animate-data-in inline-block">{total}</span> selected
    </span>
  );
}
