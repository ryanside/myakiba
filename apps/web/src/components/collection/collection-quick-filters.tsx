import { useCollectionFilters } from "@/hooks/use-collection";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import type { Category } from "@myakiba/contracts/shared/types";
import { QuickFilterChips } from "../quick-filter-chips";

type GroupLabel = keyof typeof ITEM_CATEGORY_GROUPS;

const GROUP_LABELS = Object.keys(ITEM_CATEGORY_GROUPS) as GroupLabel[];

export function CollectionQuickFilters(): React.ReactElement {
  const { filters, setFilters } = useCollectionFilters();
  const activeCategories = new Set<Category>(filters.category);

  const activeGroupLabels = GROUP_LABELS.filter((label) =>
    ITEM_CATEGORY_GROUPS[label].every((cat) => activeCategories.has(cat)),
  );

  const inActiveGroup = new Set<Category>(
    activeGroupLabels.flatMap((label) => ITEM_CATEGORY_GROUPS[label]),
  );
  const pickedAlone = [...activeCategories].filter((category) => !inActiveGroup.has(category));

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
