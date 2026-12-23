import { useCallback, useMemo, useState } from "react";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { DataGridPagination } from "@/components/reui/data-grid/data-grid-pagination";
import { DataGridTable } from "@/components/reui/data-grid/data-grid-table";
import { ScrollArea } from "@/components/ui/scroll-area";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import type {
  ColumnPinningState,
  ColumnSizingState,
  ExpandedState,
  PaginationState,
  SortingState,
  VisibilityState,
  Updater,
} from "@tanstack/react-table";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Order } from "@myakiba/contracts/orders/types";
import { useSelection, withoutOrderItems } from "@/hooks/use-selection";
import type { Saving } from "@/data/client";
import { DataGridColumnCombobox } from "../ui/data-grid-column-combobox";
import { FilterChips } from "@/components/filter-chips";
import { OrdersToolbar } from "./orders-toolbar";
import { OrdersActionBar } from "./orders-action-bar";
import { OrdersCardGrid } from "./orders-card-grid";
import { OrdersGalleryGrid } from "./orders-gallery-grid";
import { createOrdersColumns, OrderItemSelectionContext } from "./orders-columns";
import { AddLink } from "@/components/add/add-link";
import { OrderPendingContext } from "./order-pending-context";
import { GridSizeSlider } from "@/components/ui/grid-size-slider";
import { ViewToggle } from "@/components/ui/view-toggle";
import { DataToolbar } from "@/components/ui/data-toolbar";
import { GalleryLayoutToggle } from "@/components/ui/gallery-layout-toggle";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import {
  useOrdersFilters,
  useOrdersListInput,
  useOrdersQuery,
  useOrdersMutations,
} from "@/hooks/use-orders";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { withNewColumns } from "@/lib/column-order";
import { TABLE_LAYOUTS, VIEW_PREFERENCES, useViewPreference } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";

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

export default function OrdersDataGrid() {
  const [viewMode, setViewMode] = useViewPreference(VIEW_PREFERENCES.orders);
  const [cardWidth, setCardWidth] = useLocalStorage<number>("orders:cardWidth", 280);
  const [galleryLayout, setGalleryLayout] = useLocalStorage<GalleryLayout>(
    "orders:galleryLayout",
    "square",
  );
  const isTableView = viewMode === "compact" || viewMode === "table";
  const { filters, setFilters } = useOrdersFilters();
  const list = useOrdersListInput();
  const { orders, totalCount, isPending } = useOrdersQuery();
  const tableData = useMemo(() => [...orders], [orders]);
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
  } = useOrdersMutations({ filters: list });
  const { currency, locale, dateFormat } = useUserPreferences();

  const limit = filters.limit ?? DEFAULT_LIMIT;
  const offset = filters.offset ?? 0;

  const pagination = useMemo<PaginationState>(
    () => ({
      pageIndex: Math.floor(offset / limit),
      pageSize: limit,
    }),
    [offset, limit],
  );

  const sorting = useMemo<SortingState>(
    () => [
      {
        id: filters.sort ?? "createdAt",
        desc: (filters.order ?? "desc") === "desc",
      },
    ],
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
    () => ({ selectedOrderIdByCollectionId, setSelectedOrderIdByCollectionId }),
    [selectedOrderIdByCollectionId],
  );
  const [expandedRows, setExpandedRows] = useState<ExpandedState>({});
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

  const handlePaginationChange = useCallback(
    (updater: Updater<PaginationState>) => {
      const newPagination = functionalUpdate(updater, pagination);

      const newOffset = newPagination.pageIndex * newPagination.pageSize;
      setFilters({
        limit: newPagination.pageSize,
        offset: newOffset,
      });
    },
    [pagination, setFilters],
  );

  const handleSortingChange = useCallback(
    (updater: Updater<SortingState>) => {
      const newSorting = functionalUpdate(updater, sorting);

      const [sortConfig] = newSorting;
      if (sortConfig) {
        setFilters({
          sort: sortConfig.id as OrderFilters["sort"],
          order: sortConfig.desc ? "desc" : "asc",
          offset: 0,
        });
      }
    },
    [sorting, setFilters],
  );

  const table = useReactTable({
    columns,
    data: tableData,
    pageCount: Math.ceil(totalCount / limit),
    getRowId: (row: Order) => row.orderId,
    getRowCanExpand: () => true,
    state: {
      pagination,
      sorting,
      expanded: expandedRows,
      rowSelection: orderSelection,
      columnOrder,
      columnSizing,
      columnPinning,
      columnVisibility,
    },
    columnResizeMode: "onChange",
    onPaginationChange: handlePaginationChange,
    onSortingChange: handleSortingChange,
    onExpandedChange: setExpandedRows,
    onRowSelectionChange: setOrderSelection,
    onColumnOrderChange: setColumnOrder,
    onColumnSizingChange: setColumnSizing,
    onColumnPinningChange: setColumnPinning,
    onColumnVisibilityChange: setColumnVisibility,
    manualFiltering: true,
    manualSorting: true,
    manualPagination: true,
    getCoreRowModel: getCoreRowModel(),
    enableRowSelection: true,
  });

  return (
    <>
      <DataToolbar
        query={<OrdersToolbar />}
        columns={isTableView ? <DataGridColumnCombobox table={table} /> : null}
        view={
          <ViewToggle
            modes={VIEW_PREFERENCES.orders.modes}
            value={viewMode}
            onValueChange={setViewMode}
          />
        }
        add={<AddLink search={{ to: "order-new" }} />}
        chips={<FilterChips filters={filters} onRemove={setFilters} />}
      />
      <OrdersActionBar
        selectedOrderIds={selectedOrderIds}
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
              tableLayout={{
                dense: viewMode === "compact",
                columnsPinnable: true,
                columnsResizable: true,
                columnsMovable: true,
                columnsVisibility: true,
              }}
            >
              <div className="w-full space-y-2.5">
                {(() => {
                  if (isTableView) {
                    return (
                      <DataGridContainer>
                        <ScrollArea>
                          <DataGridTable />
                        </ScrollArea>
                      </DataGridContainer>
                    );
                  }
                  if (viewMode === "gallery") {
                    return (
                      <OrdersGalleryGrid
                        orders={orders}
                        tileSize={cardWidth}
                        galleryLayout={galleryLayout}
                        rowSelection={orderSelection}
                        onRowSelectionChange={setOrderSelection}
                        onEditOrder={handleEditOrder}
                        onDeleteOrders={deleteOrders}
                        currency={currency}
                        isLoading={isPending}
                      />
                    );
                  }
                  return (
                    <OrdersCardGrid
                      orders={orders}
                      cardWidth={cardWidth}
                      rowSelection={orderSelection}
                      onRowSelectionChange={setOrderSelection}
                      onEditOrder={handleEditOrder}
                      onDeleteOrders={deleteOrders}
                      currency={currency}
                      locale={locale}
                      isLoading={isPending}
                    />
                  );
                })()}
                <div className="flex items-center justify-between">
                  <div className="flex-1 text-sm text-muted-foreground">
                    {selectedOrderIds.size} row(s) selected
                  </div>
                  <DataGridPagination offset={offset} />
                </div>
              </div>
            </DataGrid>
          </OrderItemSelectionContext>
        </OrderPendingContext>
      </div>
    </>
  );
}
