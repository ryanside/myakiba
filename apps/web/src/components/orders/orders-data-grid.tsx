import { useCallback, useEffect, useMemo, useState } from "react";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridOrderedTable } from "@/components/reui/data-grid/data-grid-ordered-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type { ExpandedState, SortingState, VisibilityState, Updater } from "@tanstack/react-table";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import {
  useFilteredOutCount,
  useDeselectGone,
  useOrderItemSelection,
  useSelection,
  withoutOrderItems,
  withSelected,
} from "@/hooks/use-selection";
import type { Saving } from "@/data/client";
import { DataGridColumnCombobox } from "../ui/data-grid-column-combobox";
import { FilterChips } from "@/components/filter-chips";
import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import { OrdersToolbar } from "./orders-toolbar";
import { OrdersActionBar } from "./orders-action-bar";
import { OrdersCardGrid } from "./orders-card-grid";
import { OrdersGalleryGrid } from "./orders-gallery-grid";
import {
  compactOrdersColumns,
  createOrdersColumns,
  OrderItemSelectionContext,
} from "./orders-columns";
import { ArrangedRows } from "@/components/arranged-rows";
import { AddLink } from "@/components/add/add-link";
import { OrderPendingContext } from "./order-pending-context";
import { GridSizeSlider } from "@/components/ui/grid-size-slider";
import { ViewToggle } from "@/components/ui/view-toggle";
import { DataToolbar } from "@/components/ui/data-toolbar";
import { GalleryLayoutToggle } from "@/components/ui/gallery-layout-toggle";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import { useOrdersFilters, useOrdersQuery, useOrdersMutations } from "@/hooks/use-orders";
import { useKeptView } from "@/hooks/use-kept-view";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { useTableLayout } from "@/hooks/use-table-layout";
import { dragBlockedBy, isManual } from "@/lib/filters";
import { countOf, listSummary } from "@/lib/list-text";
import { VIEW_PREFERENCES, useViewPreference } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { useWaitingEdits } from "@/data/order-edits";
import { ORDER_ROW_FAILED, orders } from "@/data/resources/orders";
import { RowHeights } from "@/hooks/use-window-rows";
import type { OrderItemsView } from "./order-item-sub-data-grid";

const DEFAULT_VISIBILITY: VisibilityState = {
  shippingMethod: false,
  orderDate: false,
  paymentDate: false,
  shippingDate: false,
  collectionDate: false,
  shippingFee: false,
  taxes: false,
  duties: false,
  tariffs: false,
  miscFees: false,
};
const DEFAULT_COLUMN_ORDER = [
  "select",
  "drag",
  "expand",
  "title",
  "shop",
  "shippingMethod",
  "releaseDate",
  "orderDate",
  "paymentDate",
  "shippingDate",
  "collectionDate",
  "itemCount",
  "total",
  "shippingFee",
  "taxes",
  "duties",
  "tariffs",
  "miscFees",
  "status",
  "paid",
  "actions",
];

type OrdersView = {
  expanded: ExpandedState;
  readonly itemsViews: Map<string, OrderItemsView>;
  readonly heights: RowHeights;
};

const newOrdersView = (): OrdersView => ({
  expanded: {},
  itemsViews: new Map(),
  heights: new RowHeights(),
});

const selectionLabel = (count: number): string => countOf(count, "order");

const NO_ROWS: Order[] = [];

export default function OrdersDataGrid() {
  const [viewMode, setViewMode] = useViewPreference(VIEW_PREFERENCES.orders);
  const [cardWidth, setCardWidth] = useLocalStorage<number>("orders:cardWidth", 280);
  const [galleryLayout, setGalleryLayout] = useLocalStorage<GalleryLayout>(
    "orders:galleryLayout",
    "square",
  );
  const isTableView = viewMode === "compact" || viewMode === "table";
  const { filters, setFilters } = useOrdersFilters();
  const { ids, totalCount, isPending, isLoadingError, isOfOldFilter, everyOrderId } =
    useOrdersQuery();
  const withWaitingEdits = useWaitingEdits();
  const view = useKeptView(newOrdersView);
  const {
    handleEditOrder,
    handleSetOrderPaid,
    handleDeleteOrders,
    handleMerge,
    handleSplit,
    handleEditItem,
    handleDeleteItem,
    handleDeleteItems,
    handleMoveItem,
    handleMoveOrders,
    handleFillOrders,
    handleFillItems,
    isOrderPending,
    isCollectionItemPending,
    isMerging,
    isSplitting,
    isDeletingOrders,
    isDeletingItems,
    isMovingItems,
    isFillingOrders,
    isFillingItems,
  } = useOrdersMutations();
  const { currency, locale, dateFormat } = useUserPreferences();

  const isTotalKnown = !isPending && !isLoadingError && !isOfOldFilter;
  const shownTotal = isTotalKnown ? totalCount : undefined;
  const dragBlocked = dragBlockedBy({
    rows: "Orders",
    filters,
    masonry: viewMode === "gallery" && galleryLayout === "masonry",
  });

  const sorting = useMemo<SortingState>(
    () =>
      isManual(filters.sort)
        ? []
        : [{ id: filters.sort, desc: (filters.order ?? "desc") === "desc" }],
    [filters.sort, filters.order],
  );

  const {
    selection: orderSelection,
    setSelection: setOrderSelection,
    selectedIds: selectedOrderIds,
    deselect: deselectOrders,
  } = useSelection();
  const {
    selectedOrderIdByCollectionId,
    setSelectedOrderIdByCollectionId,
    selectedItems,
    deleteItem,
    deleteItems,
  } = useOrderItemSelection({ handleDeleteItem, handleDeleteItems });
  useDeselectGone(selectedOrderIds, everyOrderId, deselectOrders);
  const filteredOutOrderCount = useFilteredOutCount(
    selectedOrderIds,
    { ids, totalCount },
    isPending || isDeletingOrders || isMerging,
  );

  const deleteOrders = useCallback(
    async (orderIds: ReadonlySet<string>): Saving => {
      const deleted = await handleDeleteOrders(orderIds);
      if (deleted.isOk()) {
        deselectOrders(orderIds);
        setSelectedOrderIdByCollectionId((current) =>
          withoutOrderItems(current, (_collectionId, orderId) => orderIds.has(orderId)),
        );
      }
      return deleted;
    },
    [handleDeleteOrders, deselectOrders, setSelectedOrderIdByCollectionId],
  );
  const itemSelectionContextValue = useMemo(
    () => ({
      selectedOrderIdByCollectionId,
      setSelectedOrderIdByCollectionId,
      itemsViews: view.itemsViews,
    }),
    [selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId, view],
  );
  const [expandedRows, setExpandedRows] = useState<ExpandedState>(view.expanded);
  useEffect(() => {
    view.expanded = expandedRows;
  }, [view, expandedRows]);
  const toggleOrder = useCallback(
    (orderId: string) =>
      setOrderSelection((current) => withSelected(current, [orderId], !current[orderId])),
    [setOrderSelection],
  );
  const { layout, layoutHandlers } = useTableLayout(
    "orders",
    DEFAULT_COLUMN_ORDER,
    DEFAULT_VISIBILITY,
  );

  const pendingContextValue = useMemo(
    () => ({ isOrderPending, isCollectionItemPending }),
    [isOrderPending, isCollectionItemPending],
  );

  const fullColumns = useMemo(
    () =>
      createOrdersColumns({
        onEditOrder: handleEditOrder,
        onSetPaid: handleSetOrderPaid,
        onDeleteOrders: deleteOrders,
        onEditItem: handleEditItem,
        onDeleteItem: deleteItem,
        currency,
        locale,
        dateFormat,
      }),
    [
      handleEditItem,
      deleteItem,
      handleEditOrder,
      handleSetOrderPaid,
      deleteOrders,
      currency,
      locale,
      dateFormat,
    ],
  );
  const columns = useMemo(
    () => (viewMode === "compact" ? compactOrdersColumns(fullColumns) : fullColumns),
    [viewMode, fullColumns],
  );
  const columnVisibility = useMemo(
    () => ({
      ...layout.columnVisibility,
      ...Object.fromEntries(
        columns.flatMap(({ id, enableHiding }) =>
          enableHiding === false && id !== undefined ? [[id, true] as const] : [],
        ),
      ),
    }),
    [layout.columnVisibility, columns],
  );

  const handleSortingChange = useCallback(
    (updater: Updater<SortingState>) => {
      const [sort] = functionalUpdate(updater, sorting);
      setFilters({
        sort: sort?.id as OrderFilters["sort"],
        order: sort && (sort.desc ? "desc" : "asc"),
      });
    },
    [sorting, setFilters],
  );

  const table = useReactTable({
    columns,
    data: NO_ROWS,
    meta: { matchingIds: isPending || isOfOldFilter ? undefined : ids },
    getRowId: (row: Order) => row.orderId,
    getRowCanExpand: () => true,
    state: {
      sorting,
      expanded: expandedRows,
      rowSelection: orderSelection,
      ...layout,
      columnVisibility,
    },
    columnResizeMode: "onChange",
    onSortingChange: handleSortingChange,
    onExpandedChange: setExpandedRows,
    onRowSelectionChange: setOrderSelection,
    ...layoutHandlers,
    manualFiltering: true,
    manualSorting: true,
    getCoreRowModel: getCoreRowModel(),
    enableRowSelection: true,
  });

  return (
    <>
      <DataToolbar
        query={<OrdersToolbar dragBlocked={dragBlocked} total={shownTotal} />}
        columns={isTableView ? <DataGridColumnCombobox table={table} /> : null}
        view={
          <ViewToggle
            modes={VIEW_PREFERENCES.orders.modes}
            value={viewMode}
            onValueChange={setViewMode}
          />
        }
        add={<AddLink search={{ to: "order-new" }} />}
        chips={
          <FilterChips
            page={ORDERS_FILTERS}
            filters={filters}
            setFilters={setFilters}
            total={shownTotal}
          />
        }
      />
      <OrdersActionBar
        selectedOrderIds={selectedOrderIds}
        filteredOutOrderCount={filteredOutOrderCount}
        selectedItems={selectedItems}
        onClearOrderSelection={() => setOrderSelection({})}
        onClearSelection={() => {
          setOrderSelection({});
          setSelectedOrderIdByCollectionId(new Map());
        }}
        onMerge={handleMerge}
        onSplit={handleSplit}
        onDeleteOrders={deleteOrders}
        onMoveItem={handleMoveItem}
        onDeleteItems={deleteItems}
        onFillOrders={handleFillOrders}
        onFillItems={handleFillItems}
        isMerging={isMerging}
        isSplitting={isSplitting}
        isDeletingOrders={isDeletingOrders}
        isDeletingItems={isDeletingItems}
        isMovingItems={isMovingItems}
        isFillingOrders={isFillingOrders}
        isFillingItems={isFillingItems}
      />
      {viewMode === "grid" || viewMode === "gallery" ? (
        <div className="flex min-h-7 w-full items-center justify-center gap-3">
          <GridSizeSlider value={cardWidth} onValueChange={setCardWidth} />
          {viewMode === "gallery" ? (
            <GalleryLayoutToggle value={galleryLayout} onValueChange={setGalleryLayout} />
          ) : null}
        </div>
      ) : null}
      <div className="space-y-4">
        <OrderPendingContext value={pendingContextValue}>
          <OrderItemSelectionContext value={itemSelectionContextValue}>
            <DataGrid
              table={table}
              isLoading={isPending}
              recordCount={totalCount}
              tableAria={{ "aria-rowcount": totalCount + 1 }}
              tableLayout={{
                dense: viewMode === "compact",
                columnsPinnable: true,
                columnsResizable: true,
                columnsMovable: true,
                columnsVisibility: true,
              }}
            >
              <div className="w-full space-y-2.5">
                <ArrangedRows
                  ids={ids}
                  canMove={dragBlocked === null && !isOfOldFilter}
                  selectedIds={selectedOrderIds}
                  selectionLabel={selectionLabel}
                  onMove={handleMoveOrders}
                >
                  {(() => {
                    if (isTableView) {
                      return (
                        <DataGridContainer>
                          <ScrollArea>
                            <DataGridOrderedTable
                              ids={ids}
                              read={orders.row}
                              showRow={withWaitingEdits}
                              heights={view.heights}
                              rowHeight={viewMode === "compact" ? 45 : 53}
                              failure={ORDER_ROW_FAILED}
                            />
                          </ScrollArea>
                        </DataGridContainer>
                      );
                    }
                    if (viewMode === "gallery") {
                      return (
                        <OrdersGalleryGrid
                          ids={ids}
                          heights={view.heights}
                          tileSize={cardWidth}
                          galleryLayout={galleryLayout}
                          rowSelection={orderSelection}
                          onToggleSelection={toggleOrder}
                          onEditOrder={handleEditOrder}
                          onDeleteOrders={deleteOrders}
                          currency={currency}
                          dateFormat={dateFormat}
                          isLoading={isPending}
                        />
                      );
                    }
                    return (
                      <OrdersCardGrid
                        ids={ids}
                        heights={view.heights}
                        cardWidth={cardWidth}
                        rowSelection={orderSelection}
                        onToggleSelection={toggleOrder}
                        onEditOrder={handleEditOrder}
                        onDeleteOrders={deleteOrders}
                        currency={currency}
                        dateFormat={dateFormat}
                        locale={locale}
                        isLoading={isPending}
                      />
                    );
                  })()}
                </ArrangedRows>
                {isPending ? null : (
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {listSummary({
                      selected: selectedOrderIds.size,
                      listed: ids.length,
                      total: totalCount,
                      noun: "order",
                    })}
                  </p>
                )}
              </div>
            </DataGrid>
          </OrderItemSelectionContext>
        </OrderPendingContext>
      </div>
    </>
  );
}
