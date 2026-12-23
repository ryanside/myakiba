import { useEffect, useMemo, useState } from "react";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination";
import { DataGridExpandedPanel, DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import type { PaginationState, SortingState } from "@tanstack/react-table";
import type { OrderItem } from "@myakiba/contracts/orders/types";
import { useRead } from "@/data/client";
import { useWaitingItemEdits } from "@/data/item-edits";
import { ORDER_ITEM_PAGE_SIZE, orderItemsInput, orders } from "@/data/resources/orders";
import { shownMessageOf } from "@/data/api";
import {
  ORDER_ITEM_TABLE_LAYOUT,
  OrderItemsFailed,
  OrderItemsHeader,
  OrderItemsSelected,
  useOrderItemTable,
} from "./order-item-table";
import type { OrderItemTableProps } from "./order-item-table";

export type OrderItemsView = {
  readonly sorting: SortingState;
  readonly pagination: PaginationState;
};

const NO_ITEMS: readonly OrderItem[] = [];

/** The items under an expanded Order of the Orders page, one page at a time. */
export function OrderItemSubDataGrid({
  views,
  ...props
}: OrderItemTableProps & {
  /** Where the page and sort are kept by Order, so they survive an unmount. */
  readonly views?: Map<string, OrderItemsView>;
}) {
  const { orderId, selectedOrderIdByCollectionId } = props;
  const [sorting, setSorting] = useState<SortingState>(() => views?.get(orderId)?.sorting ?? []);
  const [pagination, setPagination] = useState<PaginationState>(
    () => views?.get(orderId)?.pagination ?? { pageIndex: 0, pageSize: ORDER_ITEM_PAGE_SIZE },
  );
  useEffect(() => {
    views?.set(orderId, { sorting, pagination });
  }, [views, orderId, sorting, pagination]);

  const { data, isPending, isError, error } = useRead(
    orders.items,
    orderItemsInput(orderId, pagination, sorting[0]),
  );
  const withWaitingEdits = useWaitingItemEdits();
  const items = useMemo(
    () => (data?.items ?? NO_ITEMS).map((item) => withWaitingEdits(item)),
    [data?.items, withWaitingEdits],
  );
  const totalCount = data?.totalCount ?? 0;
  const table = useOrderItemTable({
    ...props,
    data: items,
    itemIds: useMemo(() => items.map(({ id }) => id), [items]),
    pageCount: Math.max(1, Math.ceil(totalCount / pagination.pageSize)),
    state: { sorting, pagination },
    onSortingChange: (updater) => {
      setSorting(updater);
      setPagination((current) => ({ ...current, pageIndex: 0 }));
    },
    onPaginationChange: setPagination,
    manualPagination: true,
  });

  return (
    <DataGridExpandedPanel>
      <OrderItemsHeader orderId={orderId} table={table} />
      {isError ? (
        <OrderItemsFailed message={shownMessageOf(error)} />
      ) : (
        <DataGrid
          table={table}
          recordCount={totalCount}
          isLoading={isPending}
          loadingMode="skeleton"
          skeletonRowCount={1}
          tableLayout={ORDER_ITEM_TABLE_LAYOUT}
        >
          <div className="w-full space-y-2.5 overflow-x-auto">
            <DataGridContainer className="bg-card">
              <ScrollArea>
                <DataGridTable />
              </ScrollArea>
            </DataGridContainer>
            <div className="flex items-center justify-between">
              <div className="flex-1 text-sm text-muted-foreground">
                {isPending ? (
                  <span className="flex items-center gap-1">
                    <Skeleton className="size-4" /> of <Skeleton className="h-4 w-5" /> item(s)
                    selected
                  </span>
                ) : (
                  <OrderItemsSelected
                    orderId={orderId}
                    selectedOrderIdByCollectionId={selectedOrderIdByCollectionId}
                    total={totalCount}
                  />
                )}
              </div>
              <DataGridPagination className="pb-1.5" />
            </div>
          </div>
        </DataGrid>
      )}
    </DataGridExpandedPanel>
  );
}
