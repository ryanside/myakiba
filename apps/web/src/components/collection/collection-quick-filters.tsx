import { useCollectionFilters } from "@/hooks/use-collection";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import type { Category } from "@myakiba/contracts/shared/types";
import type { ClearedFilters } from "@/lib/filter-chips";
import { QuickFilterChips } from "../quick-filter-chips";

type GroupLabel = keyof typeof ITEM_CATEGORY_GROUPS;

const GROUP_LABELS = Object.keys(ITEM_CATEGORY_GROUPS) as GroupLabel[];

function pressedGroups(categories: readonly Category[] = []) {
  const active = new Set(categories);
  const labels = GROUP_LABELS.filter((label) =>
    ITEM_CATEGORY_GROUPS[label].every((category) => active.has(category)),
  );
  const inGroup = new Set<Category>(labels.flatMap((label) => ITEM_CATEGORY_GROUPS[label]));
  return { labels, pickedAlone: [...active].filter((category) => !inGroup.has(category)) };
}

/** The filters no pressed quick filter shows, so pressing one adds no chip and moves nothing. */
export function withoutQuickFilters(filters: CollectionFilters): CollectionFilters {
  const { pickedAlone } = pressedGroups(filters.category);
  return { ...filters, category: pickedAlone.length > 0 ? pickedAlone : undefined };
}

/** What removing a chip changes. The Category chip leaves the pressed quick filters on. */
export function removedChip(
  filters: CollectionFilters,
  cleared: ClearedFilters,
): CollectionFilters {
  if (!("category" in cleared)) return cleared;
  const { labels } = pressedGroups(filters.category);
  const category = labels.flatMap((label) => ITEM_CATEGORY_GROUPS[label]);
  return { ...cleared, category: category.length > 0 ? category : undefined };
}

export function CollectionQuickFilters(): React.ReactElement {
  const { filters, setFilters } = useCollectionFilters();
  const { labels: activeGroupLabels, pickedAlone } = pressedGroups(filters.category);

  const handleChange = (labels: GroupLabel[], isAll: boolean): void => {
    const inGroups: Category[] = labels.flatMap((label) => ITEM_CATEGORY_GROUPS[label]);
    const categories = isAll ? [] : [...new Set([...pickedAlone, ...inGroups])];

    setFilters({
      category: categories.length > 0 ? categories : undefined,
    });
  };

  return (
    <QuickFilterChips
      options={GROUP_LABELS}
      selected={activeGroupLabels}
      isAll={(filters.category?.length ?? 0) === 0}
      onChange={handleChange}
    />
  );
}
