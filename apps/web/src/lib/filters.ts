import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { OrderFilters, OrderItemIdsQuery } from "@myakiba/contracts/orders/schema";

type ListFilters = CollectionFilters | OrderFilters | Partial<OrderItemIdsQuery>;

export const isManual = (sort: ListFilters["sort"]): sort is "manual" | undefined =>
  sort === undefined || sort === "manual";

export function hasActiveFilters({ sort: _sort, order: _order, ...filters }: ListFilters): boolean {
  return Object.entries(filters).some(([key, value]) => {
    if (key === "overdue" || key === "undated") return value === true;
    return Array.isArray(value) ? value.length > 0 : value !== undefined;
  });
}

export function hasActiveFiltersOrSorting(list: ListFilters): boolean {
  return !isManual(list.sort) || hasActiveFilters(list);
}

export function dragBlockedBy({
  rows,
  filters,
  masonry,
}: {
  readonly rows: string;
  readonly filters: ListFilters;
  readonly masonry: boolean;
}): string | null {
  const steps = [
    ...(isManual(filters.sort) ? [] : ["sort by Manual"]),
    ...(hasActiveFilters(filters) ? ["clear the search and filters"] : []),
    ...(masonry ? ["switch to Square"] : []),
  ];
  return steps.length === 0 ? null : `To drag ${rows}, ${joined(steps)}.`;
}

const joined = (steps: readonly string[]): string =>
  new Intl.ListFormat("en-US", { type: "conjunction" }).format(steps);
