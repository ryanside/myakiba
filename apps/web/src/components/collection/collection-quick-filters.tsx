import { COLLECTION_FILTERS } from "@/components/collection/collection-filters";
import { QuickFilterChips } from "@/components/quick-filter-chips";
import { useCollectionFilters } from "@/hooks/use-collection";

export function CollectionQuickFilters(): React.ReactElement {
  const { filters, setFilters } = useCollectionFilters();
  return (
    <QuickFilterChips
      options={COLLECTION_FILTERS.quickOptions}
      filters={filters}
      isAll={(filters.category?.length ?? 0) === 0}
      toAll={() => ({ category: undefined })}
      setFilters={setFilters}
    />
  );
}
