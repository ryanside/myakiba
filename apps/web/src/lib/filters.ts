import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";

type ListFilters = CollectionFilters | OrderFilters;
type PageFilters = Pick<CollectionFilters, "limit" | "offset">;

export function hasActiveFiltersOrSorting({
  limit: _limit,
  offset: _offset,
  sort = "createdAt",
  order = "desc",
  ...filters
}: ListFilters & PageFilters): boolean {
  return (
    sort !== "createdAt" ||
    order !== "desc" ||
    Object.values(filters).some((value) =>
      Array.isArray(value) ? value.length > 0 : value !== undefined,
    )
  );
}
