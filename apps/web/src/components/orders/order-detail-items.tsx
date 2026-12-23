import { useCallback, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { SortingState } from "@tanstack/react-table";
import type { OrderItemIdsQuery } from "@myakiba/contracts/orders/schema";
import type { Order, OrderItem } from "@myakiba/contracts/orders/types";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { ArrangedRows } from "@/components/arranged-rows";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridOrderedTable } from "@/components/reui/data-grid/data-grid-ordered-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import { SortCombobox } from "@/components/ui/sort-combobox";
import type { SortableColumn } from "@/components/ui/sort-combobox";
import { shownMessageOf } from "@/data/api";
import { useRead } from "@/data/client";
import type { Saving } from "@/data/client";
import { useWaitingItemEdits } from "@/data/item-edits";
import { useWaitingMoves } from "@/data/manual-order";
import { NO_IDS, useEveryId } from "@/data/ordered-list";
import {
  itemIdsKey,
  ORDER_ITEM_MOVES,
  ORDER_ITEM_ROW_FAILED,
  orderItemIdsInput,
  orderItemRowRead,
  orders,
} from "@/data/resources/orders";
import type { OrderItemsMove } from "@/data/resources/orders";
import { useKeptView } from "@/hooks/use-kept-view";
import { withoutOrderItems } from "@/hooks/use-selection";
import { RowHeights } from "@/hooks/use-window-rows";
import { dragBlockedBy } from "@/lib/filters";
import { countOf } from "@/lib/list-text";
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

const SORTABLE_COLUMNS: SortableColumn[] = [
  { id: "title", label: "Item" },
  { id: "orderDate", label: "Order Date" },
  { id: "releaseDate", label: "Release" },
  { id: "count", label: "Count" },
  { id: "status", label: "Status" },
  { id: "price", label: "Price" },
  { id: "createdAt", label: "Created At" },
];

const selectionLabel = (count: number): string => countOf(count, "item");

const MAX_SKELETON_ROWS = 12;

/** The table mounts and loads its rows by id, so it holds none. */
const NO_ROWS: OrderItem[] = [];

/** Every item of an Order, on the Order's own page. The page's window scrolls them. */
export function OrderDetailItems({
  order,
  onArrangeItems,
  ...props
}: OrderItemTableProps & {
  /** Undefined while it loads. */
  readonly order: Order | undefined;
  readonly onArrangeItems: (move: OrderItemsMove) => Saving;
}): ReactNode {
  const { orderId, selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId } = props;
  const view = useKeptView(newItemsView);
  const [sorting, setSorting] = useState(view.sorting);
  useEffect(() => keepSorting(view, sorting), [view, sorting]);

  const list = useRead(orders.itemIds, orderItemIdsInput(orderId, sorting[0]));
  const { data, isPending, isPlaceholderData, isLoadingError, error } = list;
  const everyItemId = useEveryId(itemIdsKey(orderId), list, false);
  useEffect(() => {
    if (!everyItemId) return;
    const left = new Set(everyItemId);
    setSelectedOrderIdByCollectionId((current) =>
      withoutOrderItems(current, (collectionId) => !left.has(collectionId)),
    );
  }, [everyItemId, setSelectedOrderIdByCollectionId]);
  const [sort] = sorting;
  const savedIds = data?.ids ?? NO_IDS;
  const arrangedIds = useWaitingMoves(ORDER_ITEM_MOVES, savedIds);
  const ids = sort ? savedIds : arrangedIds;
  const moveItems = useCallback(
    (move: PositionOrderInput): Saving => onArrangeItems({ ...move, orderId }),
    [onArrangeItems, orderId],
  );
  const selectedIds = useMemo(
    () => new Set(selectedOrderIdByCollectionId.keys()),
    [selectedOrderIdByCollectionId],
  );
  const totalCount = data?.totalCount ?? 0;
  const isLoading = order === undefined || isPending;
  const table = useOrderItemTable({
    ...props,
    data: NO_ROWS,
    itemIds: isLoading ? undefined : ids,
    isArranged: true,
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
        sort={
          <SortCombobox
            size="sm"
            columns={SORTABLE_COLUMNS}
            currentSort={sort && { columnId: sort.id, direction: sort.desc ? "desc" : "asc" }}
            onSortChange={(id, direction) =>
              setSorting(id === null ? [] : [{ id, desc: direction === "desc" }])
            }
            unsorted={{
              label: "Manual",
              note: dragBlockedBy({
                rows: "items",
                filters: { sort: sort?.id as OrderItemIdsQuery["sort"] },
                masonry: false,
              }),
            }}
          />
        }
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
                <ArrangedRows
                  ids={ids}
                  canMove={sort === undefined && !isPlaceholderData}
                  selectedIds={selectedIds}
                  selectionLabel={selectionLabel}
                  onMove={moveItems}
                >
                  <DataGridOrderedTable
                    ids={ids}
                    read={read}
                    showRow={withWaitingEdits}
                    heights={view.heights}
                    rowHeight={49}
                    failure={ORDER_ITEM_ROW_FAILED}
                  />
                </ArrangedRows>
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
