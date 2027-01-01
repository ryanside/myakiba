import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import { useToolbarSearch } from "@/hooks/use-toolbar-search";
import { SearchPill } from "@/components/search-pill";
import { ToolbarSearchResetButton } from "@/components/toolbar-search-reset-button";
import { FilterMenu } from "@/components/filters/filter-menu";
import { COLLECTION_FILTERS } from "@/components/collection/collection-filters";
import { TOOLBAR_SEARCH_CLASS } from "@/components/ui/data-toolbar";
import { SortCombobox } from "@/components/ui/sort-combobox";
import type { SortableColumn } from "@/components/ui/sort-combobox";
import { useCollectionFilters } from "@/hooks/use-collection";
import { hasActiveFiltersOrSorting, isManual } from "@/lib/filters";

const SORTABLE_COLUMNS: SortableColumn[] = [
  { id: "itemTitle", label: "Item" },
  { id: "itemScale", label: "Scale" },
  { id: "count", label: "Count" },
  { id: "score", label: "Score" },
  { id: "shop", label: "Shop" },
  { id: "price", label: "Price" },
  { id: "releaseDate", label: "Release" },
  { id: "orderDate", label: "Order Date" },
  { id: "paymentDate", label: "Payment Date" },
  { id: "shippingDate", label: "Shipping Date" },
  { id: "collectionDate", label: "Collection Date" },
  { id: "createdAt", label: "Created At" },
];

export function CollectionToolbar({
  dragBlocked = null,
  total,
}: {
  readonly dragBlocked?: string | null;
  readonly total?: number;
}): React.JSX.Element {
  const { filters, setFilters, resetFilters } = useCollectionFilters();
  const { inputRef, searchResetKey, hasSearchDraft, onSearchTextChange, resetSearch } =
    useToolbarSearch(resetFilters);
  const currentSort = isManual(filters.sort)
    ? null
    : { columnId: filters.sort, direction: filters.order ?? "desc" };

  const handleSortChange = (columnId: string | null, direction: "asc" | "desc" | null): void => {
    setFilters({
      sort: (columnId ?? undefined) as CollectionFilters["sort"],
      order: direction ?? undefined,
    });
  };

  return (
    <>
      <SearchPill
        key={searchResetKey}
        value={filters.search ?? ""}
        onChange={(value) => setFilters({ search: value || undefined })}
        placeholder="Search"
        aria-label="Search Collection"
        ref={inputRef}
        onTextChange={onSearchTextChange}
        className={TOOLBAR_SEARCH_CLASS}
      />
      <FilterMenu
        page={COLLECTION_FILTERS}
        filters={filters}
        setFilters={setFilters}
        total={total}
      />
      <SortCombobox
        columns={SORTABLE_COLUMNS}
        currentSort={currentSort}
        onSortChange={handleSortChange}
        unsorted={{ label: "Manual", note: dragBlocked }}
      />
      <ToolbarSearchResetButton
        disabled={!hasActiveFiltersOrSorting(filters) && !hasSearchDraft}
        onReset={resetSearch}
      />
    </>
  );
}
