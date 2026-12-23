import {
  useDeselectGone,
  useFilteredOutCount,
  useSelection,
  withSelected,
} from "@/hooks/use-selection";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import type { Saving } from "@/data/client";
import type {
  ColumnPinningState,
  ColumnSizingState,
  Updater,
  SortingState,
  VisibilityState,
} from "@tanstack/react-table";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import { useCallback, useMemo } from "react";
import { functionalUpdate, getCoreRowModel, useReactTable } from "@tanstack/react-table";
import { ArrangedRows } from "@/components/arranged-rows";
import { DataGrid, DataGridContainer } from "@/components/reui/data-grid/data-grid";
import { ScrollArea } from "../ui/scroll-area";
import { DataGridOrderedTable } from "@/components/reui/data-grid/data-grid-ordered-table";
import { DataGridColumnCombobox } from "../ui/data-grid-column-combobox";
import { CollectionToolbar } from "./collection-toolbar";
import { JustAddedChip } from "./just-added-chip";
import { CollectionActionBar } from "./collection-action-bar";
import { CollectionCardGrid } from "./collection-card-grid";
import { CollectionGalleryGrid } from "./collection-gallery-grid";
import { createCollectionColumns } from "./collection-columns";
import { AddLink } from "@/components/add/add-link";
import { CollectionPendingContext } from "./collection-pending-context";
import { GridSizeSlider } from "@/components/ui/grid-size-slider";
import { ViewToggle } from "@/components/ui/view-toggle";
import { DataToolbar } from "@/components/ui/data-toolbar";
import { GalleryLayoutToggle } from "@/components/ui/gallery-layout-toggle";
import type { GalleryLayout } from "@/components/ui/gallery-layout-toggle";
import {
  useCollectionFilters,
  useCollectionOrderMutations,
  useCollectionQuery,
  useCollectionMutations,
} from "@/hooks/use-collection";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { TABLE_LAYOUTS, VIEW_PREFERENCES, useViewPreference } from "@/lib/layout-preferences";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { withNewColumns } from "@/lib/column-order";
import { dragBlockedBy, isManual } from "@/lib/filters";
import { countOf, listSummary } from "@/lib/list-text";
import { useWaitingItemEdits } from "@/data/item-edits";
import { COLLECTION_ROW_FAILED, collection } from "@/data/resources/collection";
import { useKeptView } from "@/hooks/use-kept-view";
import { RowHeights } from "@/hooks/use-window-rows";

const DEFAULT_VISIBILITY: VisibilityState = {
  itemScale: false,
  count: false,
  orderDate: false,
  paymentDate: false,
  shippingDate: false,
  releaseDate: false,
};
const DEFAULT_COLUMN_ORDER = [
  "select",
  "drag",
  "itemTitle",
  "itemScale",
  "count",
  "score",
  "price",
  "releaseDate",
  "shop",
  "orderTitle",
  "orderDate",
  "paymentDate",
  "shippingDate",
  "collectionDate",
  "actions",
];

/** What Back finds again. */
const newCollectionView = () => ({ heights: new RowHeights() });

const selectionLabel = (count: number): string => countOf(count, "item");

/** The table mounts and loads its rows by id, so it holds none. */
const NO_ROWS: CollectionItem[] = [];

export const CollectionDataGrid = () => {
  const [viewMode, setViewMode] = useViewPreference(VIEW_PREFERENCES.collection);
  const [cardWidth, setCardWidth] = useLocalStorage<number>("collection:cardWidth", 180);
  const [galleryLayout, setGalleryLayout] = useLocalStorage<GalleryLayout>(
    "collection:galleryLayout",
    "square",
  );
  const isTableView = viewMode === "compact" || viewMode === "table";
  const { filters, setFilters } = useCollectionFilters();
  const { ids, totalCount, isPending, isOfOldFilter, everyItemId } = useCollectionQuery();
  const { heights } = useKeptView(newCollectionView);
  const withWaitingEdits = useWaitingItemEdits();
  const {
    handleEditCollectionItem,
    handleDeleteCollectionItems,
    handleFillCollectionItems,
    handleMoveCollectionItems,
    isCollectionPending,
    isDeletingCollectionItems,
    isFillingCollectionItems,
  } = useCollectionMutations();
  const {
    handleAddCollectionItemsToOrder,
    handleAddCollectionItemsToNewOrder,
    isCollectionOrderPending,
    isMovingCollectionItems,
    isSplittingCollectionItems,
  } = useCollectionOrderMutations();
  const { currency, locale, dateFormat } = useUserPreferences();

  const dragBlocked = dragBlockedBy({
    rows: "items",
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
    selection: collectionSelection,
    setSelection: setCollectionSelection,
    selectedIds: selectedCollectionIds,
    deselect: deselectCollectionItems,
  } = useSelection();
  useDeselectGone(selectedCollectionIds, everyItemId, deselectCollectionItems);
  const filteredOutCount = useFilteredOutCount(
    selectedCollectionIds,
    { ids, totalCount },
    isPending || isDeletingCollectionItems,
  );
  const toggleSelection = useCallback(
    (id: string) => setCollectionSelection((current) => withSelected(current, [id], !current[id])),
    [setCollectionSelection],
  );

  const deleteCollectionItems = useCallback(
    async (collectionIds: ReadonlySet<string>): Saving => {
      const deleted = await handleDeleteCollectionItems(collectionIds);
      if (deleted.isOk()) deselectCollectionItems(collectionIds);
      return deleted;
    },
    [handleDeleteCollectionItems, deselectCollectionItems],
  );

  const selectedItems = useMemo(
    () => ({
      collectionIds: selectedCollectionIds,
      orderIds: new Set<string>(),
    }),
    [selectedCollectionIds],
  );

  const [columnVisibility, setColumnVisibility] = useLocalStorage<VisibilityState>(
    TABLE_LAYOUTS.collection.visibility,
    DEFAULT_VISIBILITY,
  );
  const [savedColumnOrder, setColumnOrder] = useLocalStorage<string[]>(
    TABLE_LAYOUTS.collection.order,
    DEFAULT_COLUMN_ORDER,
  );
  const columnOrder = useMemo(
    () => withNewColumns(savedColumnOrder, DEFAULT_COLUMN_ORDER),
    [savedColumnOrder],
  );
  const [columnSizing, setColumnSizing] = useLocalStorage<ColumnSizingState>(
    TABLE_LAYOUTS.collection.sizing,
    {},
  );
  const [columnPinning, setColumnPinning] = useLocalStorage<ColumnPinningState>(
    TABLE_LAYOUTS.collection.pinning,
    {},
  );

  const pendingContextValue = useMemo(
    () => ({
      isItemPending: (id: string) => isCollectionPending(id) || isCollectionOrderPending(id),
    }),
    [isCollectionPending, isCollectionOrderPending],
  );

  const columns = useMemo(
    () =>
      createCollectionColumns({
        onEditCollectionItem: handleEditCollectionItem,
        onDeleteCollectionItems: deleteCollectionItems,
        onAddCollectionItemsToOrder: handleAddCollectionItemsToOrder,
        onAddCollectionItemsToNewOrder: handleAddCollectionItemsToNewOrder,
        currency,
        locale,
        dateFormat,
      }),
    [
      currency,
      locale,
      dateFormat,
      handleEditCollectionItem,
      deleteCollectionItems,
      handleAddCollectionItemsToOrder,
      handleAddCollectionItemsToNewOrder,
    ],
  );

  const handleSortingChange = useCallback(
    (updater: Updater<SortingState>) => {
      const [sort] = functionalUpdate(updater, sorting);
      setFilters({
        sort: sort?.id as CollectionFilters["sort"],
        order: sort && (sort.desc ? "desc" : "asc"),
      });
    },
    [sorting, setFilters],
  );

  const table = useReactTable({
    columns,
    data: NO_ROWS,
    meta: { matchingIds: isPending || isOfOldFilter ? undefined : ids },
    getRowId: (row: CollectionItem) => row.id,
    state: {
      sorting,
      rowSelection: collectionSelection,
      columnOrder,
      columnSizing,
      columnPinning,
      columnVisibility,
    },
    columnResizeMode: "onChange",
    onSortingChange: handleSortingChange,
    onRowSelectionChange: setCollectionSelection,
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
    <CollectionPendingContext value={pendingContextValue}>
      <DataToolbar
        query={<CollectionToolbar dragBlocked={dragBlocked} />}
        columns={isTableView ? <DataGridColumnCombobox table={table} /> : null}
        view={
          <ViewToggle
            modes={VIEW_PREFERENCES.collection.modes}
            value={viewMode}
            onValueChange={setViewMode}
          />
        }
        add={<AddLink search={{ to: "collection" }} />}
      />
      {filters.ids ? (
        <JustAddedChip
          count={filters.ids.length}
          onShowAll={() => setFilters({ ids: undefined })}
        />
      ) : null}
      <CollectionActionBar
        selectedItems={selectedItems}
        filteredOutCount={filteredOutCount}
        onClearSelection={() => setCollectionSelection({})}
        onDeleteCollectionItems={deleteCollectionItems}
        onAddCollectionItemsToOrder={handleAddCollectionItemsToOrder}
        onAddCollectionItemsToNewOrder={handleAddCollectionItemsToNewOrder}
        onFillCollectionItems={handleFillCollectionItems}
        isDeletingCollectionItems={isDeletingCollectionItems}
        isAddingCollectionItemsToOrder={isMovingCollectionItems}
        isCreatingCollectionOrder={isSplittingCollectionItems}
        isFillingCollectionItems={isFillingCollectionItems}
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
              selectedIds={selectedCollectionIds}
              selectionLabel={selectionLabel}
              onMove={handleMoveCollectionItems}
            >
              {(() => {
                if (isTableView) {
                  return (
                    <DataGridContainer>
                      <ScrollArea>
                        <DataGridOrderedTable
                          ids={ids}
                          read={collection.row}
                          showRow={withWaitingEdits}
                          heights={heights}
                          rowHeight={viewMode === "compact" ? 49 : 57}
                          failure={COLLECTION_ROW_FAILED}
                        />
                      </ScrollArea>
                    </DataGridContainer>
                  );
                }
                if (viewMode === "gallery") {
                  return (
                    <CollectionGalleryGrid
                      ids={ids}
                      heights={heights}
                      tileSize={cardWidth}
                      galleryLayout={galleryLayout}
                      rowSelection={collectionSelection}
                      onToggleSelection={toggleSelection}
                      onEditCollectionItem={handleEditCollectionItem}
                      onDeleteCollectionItems={deleteCollectionItems}
                      onAddCollectionItemsToOrder={handleAddCollectionItemsToOrder}
                      onAddCollectionItemsToNewOrder={handleAddCollectionItemsToNewOrder}
                      currency={currency}
                      dateFormat={dateFormat}
                      isLoading={isPending}
                    />
                  );
                }
                return (
                  <CollectionCardGrid
                    ids={ids}
                    heights={heights}
                    cardWidth={cardWidth}
                    rowSelection={collectionSelection}
                    onToggleSelection={toggleSelection}
                    onEditCollectionItem={handleEditCollectionItem}
                    onDeleteCollectionItems={deleteCollectionItems}
                    onAddCollectionItemsToOrder={handleAddCollectionItemsToOrder}
                    onAddCollectionItemsToNewOrder={handleAddCollectionItemsToNewOrder}
                    currency={currency}
                    locale={locale}
                    dateFormat={dateFormat}
                    isLoading={isPending}
                  />
                );
              })()}
            </ArrangedRows>
            {isPending ? null : (
              <p className="text-sm text-muted-foreground tabular-nums">
                {listSummary({
                  selected: selectedCollectionIds.size,
                  listed: ids.length,
                  total: totalCount,
                  noun: "item",
                })}
              </p>
            )}
          </div>
        </DataGrid>
      </div>
    </CollectionPendingContext>
  );
};
