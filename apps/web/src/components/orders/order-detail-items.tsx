import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { SortingState } from "@tanstack/react-table";
import type { Order, OrderItem } from "@myakiba/contracts/orders/types";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridOrderedTable } from "@/components/reui/data-grid/data-grid-ordered-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { shownMessageOf } from "@/data/api";
import { useRead } from "@/data/client";
import { useEveryId } from "@/data/ordered-list";
import { useWaitingItemEdits } from "@/data/item-edits";
import {
  itemIdsKey,
  ORDER_ITEM_ROW_FAILED,
  orderItemIdsInput,
  orderItemRowRead,
  orders,
} from "@/data/resources/orders";
import { useKeptView } from "@/hooks/use-kept-view";
import { withoutOrderItems } from "@/hooks/use-selection";
import { RowHeights } from "@/hooks/use-window-rows";
import {
  ORDER_ITEM_TABLE_LAYOUT,
  OrderItemsFailed,
  OrderItemsHeader,
  OrderItemsSelected,
  useOrderItemTable,
} from "./order-item-table";
import type { OrderItemTableProps } from "./order-item-table";

/** What Back finds again. */
type ItemsView = { sorting: SortingState; readonly heights: RowHeights };
const newItemsView = (): ItemsView => ({ sorting: [], heights: new RowHeights() });

function keepSorting(view: ItemsView, sorting: SortingState): void {
  view.sorting = sorting;
}

const MAX_SKELETON_ROWS = 12;
const NO_IDS: readonly string[] = [];

/** The table mounts and loads its rows by id, so it holds none. */
const NO_ROWS: OrderItem[] = [];

/** Every item of an Order, on the Order's own page. The page's window scrolls them. */
export function OrderDetailItems({
  order,
  ...props
}: OrderItemTableProps & {
  /** Undefined while it loads. */
  readonly order: Order | undefined;
}): ReactNode {
  const { orderId, selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId } = props;
  const view = useKeptView(newItemsView);
  const [sorting, setSorting] = useState(view.sorting);
  useEffect(() => keepSorting(view, sorting), [view, sorting]);

  const list = useRead(orders.itemIds, orderItemIdsInput(orderId, sorting[0]));
  const { data, isPending, isLoadingError, error } = list;
  const everyItemId = useEveryId(itemIdsKey(orderId), list, false);
  useEffect(() => {
    if (!everyItemId) return;
    const left = new Set(everyItemId);
    setSelectedOrderIdByCollectionId((current) =>
      withoutOrderItems(current, (collectionId) => !left.has(collectionId)),
    );
  }, [everyItemId, setSelectedOrderIdByCollectionId]);
  const ids = data?.ids ?? NO_IDS;
  const totalCount = data?.totalCount ?? 0;
  const isLoading = order === undefined || isPending;
  const table = useOrderItemTable({
    ...props,
    data: NO_ROWS,
    itemIds: isLoading ? undefined : ids,
    state: { sorting },
    onSortingChange: setSorting,
  });
  const read = useMemo(() => orderItemRowRead(orderId), [orderId]);
  const withWaitingEdits = useWaitingItemEdits();

  return (
    <section className="flex flex-col gap-3" aria-busy={order === undefined}>
      <OrderItemsHeader
        orderId={orderId}
        table={table}
        heading={
          order ? (
            <h2 className="text-base font-medium text-foreground">
              Items (<span className="animate-data-in">{order.itemCount}</span>)
            </h2>
          ) : (
            <h2 className="flex items-center gap-1 text-base font-medium text-foreground">
              Items (<Skeleton className="size-2 rounded-[2px]" />)
            </h2>
          )
        }
      />
      {isLoadingError && order ? (
        <OrderItemsFailed message={shownMessageOf(error)} />
      ) : (
        <DataGrid
          table={table}
          recordCount={totalCount}
          isLoading={isLoading}
          skeletonRowCount={Math.min(Math.max(order?.itemCount ?? 1, 1), MAX_SKELETON_ROWS)}
          tableAria={{ "aria-rowcount": totalCount + 1 }}
          tableLayout={ORDER_ITEM_TABLE_LAYOUT}
        >
          <div className="w-full space-y-2.5 overflow-x-auto">
            <DataGridContainer>
              <ScrollArea>
                <DataGridOrderedTable
                  ids={ids}
                  read={read}
                  showRow={withWaitingEdits}
                  heights={view.heights}
                  rowHeight={49}
                  failure={ORDER_ITEM_ROW_FAILED}
                />
              </ScrollArea>
            </DataGridContainer>
            {isLoading ? null : (
              // Empty, it keeps its line, so clearing the selection at the page's end moves nothing.
              <div className="min-h-5 text-sm text-muted-foreground">
                <OrderItemsSelected
                  orderId={orderId}
                  selectedOrderIdByCollectionId={selectedOrderIdByCollectionId}
                  listed={ids.length}
                  total={totalCount}
                />
              </div>
            )}
          </div>
        </DataGrid>
      )}
    </section>
  );
}
