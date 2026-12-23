import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { OrderFilters, OrderItemIdsQuery } from "@myakiba/contracts/orders/schema";

type ListFilters = CollectionFilters | OrderFilters | Partial<OrderItemIdsQuery>;

/** Whether a list is in Manual Order, the one it has until the collector picks a sort. */
export const isManual = (sort: ListFilters["sort"]): sort is "manual" | undefined =>
  sort === undefined || sort === "manual";

export function hasActiveFilters({ sort: _sort, order: _order, ...filters }: ListFilters): boolean {
  return Object.values(filters).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== undefined,
  );
}

export function hasActiveFiltersOrSorting(list: ListFilters): boolean {
  return !isManual(list.sort) || hasActiveFilters(list);
}

/** What to change before rows can be dragged, or null when they can. */
export function dragBlockedBy({
  rows,
  filters,
  masonry,
}: {
  /** The rows' name, such as "Orders". */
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
