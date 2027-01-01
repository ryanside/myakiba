import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import { useToolbarSearch } from "@/hooks/use-toolbar-search";
import { SearchPill } from "@/components/search-pill";
import { ToolbarSearchResetButton } from "@/components/toolbar-search-reset-button";
import { FilterMenu } from "@/components/filters/filter-menu";
import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import { TOOLBAR_SEARCH_CLASS } from "@/components/ui/data-toolbar";
import { SortCombobox } from "@/components/ui/sort-combobox";
import type { SortableColumn } from "@/components/ui/sort-combobox";
import { useOrdersFilters } from "@/hooks/use-orders";
import { hasActiveFiltersOrSorting, isManual } from "@/lib/filters";

const SORTABLE_COLUMNS: SortableColumn[] = [
  { id: "title", label: "Order" },
  { id: "shop", label: "Shop" },
  { id: "orderDate", label: "Order Date" },
  { id: "paymentDate", label: "Payment Date" },
  { id: "shippingDate", label: "Shipping Date" },
  { id: "collectionDate", label: "Collection Date" },
  { id: "releaseDate", label: "Release" },
  { id: "shippingMethod", label: "Shipping Method" },
  { id: "total", label: "Total" },
  { id: "shippingFee", label: "Shipping Fee" },
  { id: "taxes", label: "Taxes" },
  { id: "duties", label: "Duties" },
  { id: "tariffs", label: "Tariffs" },
  { id: "miscFees", label: "Misc Fees" },
  { id: "itemCount", label: "Items" },
  { id: "status", label: "Status" },
  { id: "paid", label: "Paid" },
  { id: "createdAt", label: "Created At" },
];

export function OrdersToolbar({
  dragBlocked = null,
  total,
}: {
  readonly dragBlocked?: string | null;
  readonly total?: number;
}): React.JSX.Element {
  const { filters, setFilters, resetFilters } = useOrdersFilters();
  const { inputRef, searchResetKey, hasSearchDraft, onSearchTextChange, resetSearch } =
    useToolbarSearch(resetFilters);
  const currentSort = isManual(filters.sort)
    ? null
    : { columnId: filters.sort, direction: filters.order ?? "desc" };

  const handleSortChange = (columnId: string | null, direction: "asc" | "desc" | null): void => {
    setFilters({
      sort: (columnId ?? undefined) as OrderFilters["sort"],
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
        aria-label="Search Orders"
        ref={inputRef}
        onTextChange={onSearchTextChange}
        className={TOOLBAR_SEARCH_CLASS}
      />
      <FilterMenu page={ORDERS_FILTERS} filters={filters} setFilters={setFilters} total={total} />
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
