import { useCallback, useEffect, useMemo, useState } from "react";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridOrderedTable } from "@/components/reui/data-grid/data-grid-ordered-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type {
  ColumnPinningState,
  ColumnSizingState,
  ExpandedState,
  SortingState,
  VisibilityState,
  Updater,
} from "@tanstack/react-table";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { useSelection, withoutOrderItems, withSelected } from "@/hooks/use-selection";
import type { Saving } from "@/data/client";
import { DataGridColumnCombobox } from "../ui/data-grid-column-combobox";
import { OrdersToolbar } from "./orders-toolbar";
import { OrdersActionBar } from "./orders-action-bar";
import { OrdersCardGrid } from "./orders-card-grid";
import { OrdersGalleryGrid } from "./orders-gallery-grid";
import { createOrdersColumns, OrderItemSelectionContext } from "./orders-columns";
import { ArrangedRows } from "@/components/arranged-rows";
import type { MoveToEnd } from "@/components/arranged-rows";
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
import { withNewColumns } from "@/lib/column-order";
import { dragBlockedBy, isManual } from "@/lib/filters";
import { TABLE_LAYOUTS, VIEW_PREFERENCES, useViewPreference } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { ORDER_ROW_FAILED, orders, useWaitingEdits } from "@/data/resources/orders";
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

/** What Back finds again: the expanded rows, their items' page and sort, and how tall each row was. */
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

const selectionLabel = (count: number): string => `${count.toLocaleString("en-US")} orders`;

/** The table mounts and loads its rows by id, so it holds none. */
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
  const { ids, totalCount, isPending } = useOrdersQuery();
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

  const dragBlocked = dragBlockedBy({
    rows: "Orders",
    filters,
    masonry: viewMode === "gallery" && galleryLayout === "masonry",
  });
  const moveToEnd = useCallback<MoveToEnd>(
    (id, placement) => handleMoveOrders({ movedIds: [id], anchorId: null, placement }),
    [handleMoveOrders],
  );
  const onMoveToEnd = dragBlocked === null && ids.length > 1 ? moveToEnd : undefined;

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
  const [selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId] = useState(
    new Map<string, string>(),
  );
  // No filter hides an Order past the most a list holds, nor one that a delete or a merge takes off
  // the list before it saves.
  const showsEveryMatch =
    ids.length === totalCount && !(isPending || isDeletingOrders || isMerging);
  const filteredOutOrderCount = useMemo(
    () => (showsEveryMatch ? selectedOrderIds.difference(new Set(ids)).size : 0),
    [showsEveryMatch, selectedOrderIds, ids],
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
    [handleDeleteOrders, deselectOrders],
  );
  const deleteItems = useCallback(
    async (collectionIds: ReadonlySet<string>): Saving => {
      const deleted = await handleDeleteItems(collectionIds);
      if (deleted.isOk()) {
        setSelectedOrderIdByCollectionId((current) =>
          withoutOrderItems(current, (collectionId) => collectionIds.has(collectionId)),
        );
      }
      return deleted;
    },
    [handleDeleteItems],
  );
  const deleteItem = useCallback(
    async (orderId: string, itemId: string): Saving => {
      const deleted = await handleDeleteItem(orderId, itemId);
      if (deleted.isOk()) {
        setSelectedOrderIdByCollectionId((current) =>
          withoutOrderItems(current, (collectionId) => collectionId === itemId),
        );
      }
      return deleted;
    },
    [handleDeleteItem],
  );
  const selectedItems = useMemo(
    () => ({
      collectionIds: new Set(selectedOrderIdByCollectionId.keys()),
      orderIds: new Set(selectedOrderIdByCollectionId.values()),
    }),
    [selectedOrderIdByCollectionId],
  );
  const itemSelectionContextValue = useMemo(
    () => ({
      selectedOrderIdByCollectionId,
      setSelectedOrderIdByCollectionId,
      itemsViews: view.itemsViews,
    }),
    [selectedOrderIdByCollectionId, view],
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
  const [savedColumnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>(
    TABLE_LAYOUTS.orders.visibility,
    DEFAULT_VISIBILITY,
  );
  const [savedColumnOrder, setColumnOrder] = useLocalStorage<string[]>(
    TABLE_LAYOUTS.orders.order,
    DEFAULT_COLUMN_ORDER,
  );
  const columnOrder = useMemo(
    () => withNewColumns(savedColumnOrder, DEFAULT_COLUMN_ORDER),
    [savedColumnOrder],
  );
  const [columnSizing, setColumnSizing] = useLocalStorage<ColumnSizingState>(
    TABLE_LAYOUTS.orders.sizing,
    {},
  );
  const [columnPinning, setColumnPinning] = useLocalStorage<ColumnPinningState>(
    TABLE_LAYOUTS.orders.pinning,
    {},
  );

  const pendingContextValue = useMemo(
    () => ({ isOrderPending, isCollectionItemPending }),
    [isOrderPending, isCollectionItemPending],
  );

  const columns = useMemo(
    () =>
      createOrdersColumns({
        onEditOrder: handleEditOrder,
        onSetPaid: handleSetOrderPaid,
        onDeleteOrders: deleteOrders,
        onEditItem: handleEditItem,
        onDeleteItem: deleteItem,
        onMoveToEnd,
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
      onMoveToEnd,
      currency,
      locale,
      dateFormat,
    ],
  );
  const columnVisibility = useMemo(
    () => ({
      ...savedColumnVisibility,
      ...Object.fromEntries(
        columns.flatMap(({ id, enableHiding }) =>
          enableHiding === false && id !== undefined ? [[id, true] as const] : [],
        ),
      ),
    }),
    [savedColumnVisibility, columns],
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
    meta: { matchingIds: ids },
    getRowId: (row: Order) => row.orderId,
    getRowCanExpand: () => true,
    state: {
      sorting,
      expanded: expandedRows,
      rowSelection: orderSelection,
      columnOrder,
      columnSizing,
      columnPinning,
      columnVisibility,
    },
    columnResizeMode: "onChange",
    onSortingChange: handleSortingChange,
    onExpandedChange: setExpandedRows,
    onRowSelectionChange: setOrderSelection,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnPinningChange: setColumnPinning,
    onColumnVisibilityChange: setColumnVisibility,
    manualFiltering: true,
    manualSorting: true,
    getCoreRowModel: getCoreRowModel(),
    enableRowSelection: true,
  });

  return (
    <>
      <DataToolbar
        query={<OrdersToolbar dragBlocked={dragBlocked} />}
        columns={isTableView ? <DataGridColumnCombobox table={table} /> : null}
        view={
          <ViewToggle
            modes={VIEW_PREFERENCES.orders.modes}
            value={viewMode}
            onValueChange={setViewMode}
          />
        }
        add={<AddLink search={{ to: "order-new" }} />}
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
        <div className="flex w-full items-center justify-center gap-3">
          <GridSizeSlider value={cardWidth} onValueChange={setCardWidth} min={120} max={300} />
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
                          onMoveToEnd={onMoveToEnd}
                          currency={currency}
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
                        onMoveToEnd={onMoveToEnd}
                        currency={currency}
                        locale={locale}
                        isLoading={isPending}
                      />
                    );
                  })()}
                </ArrangedRows>
                {isPending ? null : (
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {footerText(selectedOrderIds.size, ids.length, totalCount)}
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

function footerText(selected: number, listed: number, total: number): string {
  const orderCount =
    listed < total
      ? `First ${listed.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} orders`
      : `${total.toLocaleString("en-US")} ${total === 1 ? "order" : "orders"}`;
  return selected > 0 ? `${selected.toLocaleString("en-US")} selected · ${orderCount}` : orderCount;
}
