import { FilterIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import { useToolbarSearch } from "@/hooks/use-toolbar-search";
import { SearchPill } from "@/components/search-pill";
import { ToolbarSearchResetButton } from "@/components/toolbar-search-reset-button";
import FiltersForm from "@/components/collection/filters-form";
import { Button } from "@/components/ui/button";
import { ControlLabel, ControlTooltip } from "@/components/ui/control-tooltip";
import { TOOLBAR_LABEL_CLASS, TOOLBAR_SEARCH_CLASS } from "@/components/ui/data-toolbar";
import { SortCombobox } from "@/components/ui/sort-combobox";
import type { SortableColumn } from "@/components/ui/sort-combobox";
import { useCollectionFilters } from "@/hooks/use-collection";
import { hasActiveFiltersOrSorting, isManual } from "@/lib/filters";
import { useUserPreferences } from "@/hooks/use-user-preferences";

const SORTABLE_COLUMNS: SortableColumn[] = [
  { id: "itemTitle", label: "Item" },
  { id: "itemScale", label: "Scale" },
  { id: "count", label: "Count" },
  { id: "score", label: "Score" },
  { id: "shop", label: "Shop" },
  { id: "price", label: "Price" },
  { id: "orderDate", label: "Order Date" },
  { id: "paymentDate", label: "Payment Date" },
  { id: "shippingDate", label: "Shipping Date" },
  { id: "collectionDate", label: "Collection Date" },
  { id: "createdAt", label: "Created At" },
];

export function CollectionToolbar({
  dragBlocked = null,
}: {
  /** What to change before Collection Items can be dragged, or null when they can. */
  readonly dragBlocked?: string | null;
}): React.JSX.Element {
  const { filters, setFilters, resetFilters } = useCollectionFilters();
  const { inputRef, searchResetKey, hasSearchDraft, onSearchTextChange, resetSearch } =
    useToolbarSearch(resetFilters);
  const { currency } = useUserPreferences();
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
        onChange={(value) => setFilters({ search: value.toString() || undefined })}
        placeholder="Search"
        aria-label="Search Collection"
        ref={inputRef}
        onTextChange={onSearchTextChange}
        className={TOOLBAR_SEARCH_CLASS}
      />
      <FiltersForm
        renderTrigger={
          <ControlTooltip label="Filters">
            <Button variant="outline">
              <HugeiconsIcon icon={FilterIcon} data-icon="inline-start" />
              <ControlLabel className={TOOLBAR_LABEL_CLASS}>Filters</ControlLabel>
            </Button>
          </ControlTooltip>
        }
        currentFilters={{ ...filters }}
        onApplyFilters={(newFilters) => setFilters({ ...filters, ...newFilters })}
        currency={currency}
      />
      <SortCombobox
        columns={SORTABLE_COLUMNS}
        currentSort={currentSort}
        onSortChange={handleSortChange}
        unsorted={{ label: "Manual", note: dragBlocked }}
      />
      {hasActiveFiltersOrSorting(filters) || hasSearchDraft ? (
        <ToolbarSearchResetButton onReset={resetSearch} />
      ) : null}
    </>
  );
}
