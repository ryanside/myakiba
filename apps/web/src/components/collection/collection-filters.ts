import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import {
  CATEGORIES,
  CONDITIONS,
  CURRENCIES,
  ITEM_CATEGORY_GROUPS,
  SHIPPING_METHODS,
} from "@myakiba/contracts/shared/constants";
import type { Category } from "@myakiba/contracts/shared/types";
import { getCategoryColor } from "@/lib/category-colors";
import { PAST_PRESETS } from "@/lib/date-presets";
import { releasePriceCurrency } from "@/lib/filter-chips";
import type { PageFilters, QuickOption } from "@/lib/filter-fields";

type GroupLabel = keyof typeof ITEM_CATEGORY_GROUPS;
const GROUP_LABELS = Object.keys(ITEM_CATEGORY_GROUPS) as GroupLabel[];

const orNone = (categories: readonly Category[]): Pick<CollectionFilters, "category"> => ({
  category: categories.length > 0 ? [...categories] : undefined,
});

const isGroupOn = (label: GroupLabel, categories: readonly Category[] = []): boolean =>
  ITEM_CATEGORY_GROUPS[label].every((category) => categories.includes(category));

const inPressedGroups = (categories: readonly Category[] = []): readonly Category[] =>
  GROUP_LABELS.filter((label) => isGroupOn(label, categories)).flatMap(
    (label) => ITEM_CATEGORY_GROUPS[label],
  );

const groupOption = (label: GroupLabel): QuickOption<CollectionFilters> => {
  const ofGroup = new Set<Category>(ITEM_CATEGORY_GROUPS[label]);
  return {
    label,
    of: "category",
    isOn: ({ category }) => isGroupOn(label, category),
    toggle: ({ category = [] }) => {
      const others = category.filter((other) => !ofGroup.has(other));
      return orNone(isGroupOn(label, category) ? others : [...others, ...ofGroup]);
    },
  };
};

export const COLLECTION_FILTERS: PageFilters<CollectionFilters> = {
  noun: "item",
  fieldGroups: [
    [
      {
        kind: "options",
        key: "category",
        options: CATEGORIES.map((value) => ({ value, color: getCategoryColor(value) })),
      },
      { kind: "entries", key: "entries" },
      { kind: "vocabulary", key: "shop", list: "collectionShops" },
      { kind: "vocabulary", key: "tags", list: "collectionTags" },
      { kind: "vocabulary", key: "scale", list: "collectionScales" },
      { kind: "amounts", min: "paidMin", max: "paidMax" },
    ],
    [
      {
        kind: "dates",
        from: "relDateStart",
        to: "relDateEnd",
        presets: ["This month", "Last month", "This year", "Last year"],
      },
      {
        kind: "amounts",
        min: "relPriceMin",
        max: "relPriceMax",
        currencyOf: ({ relCurrency }) => releasePriceCurrency(relCurrency),
      },
      { kind: "options", key: "relCurrency", options: CURRENCIES.map((value) => ({ value })) },
      { kind: "options", key: "condition", options: CONDITIONS.map((value) => ({ value })) },
      { kind: "dates", from: "payDateStart", to: "payDateEnd", presets: PAST_PRESETS },
      { kind: "dates", from: "shipDateStart", to: "shipDateEnd", presets: PAST_PRESETS },
      { kind: "dates", from: "colDateStart", to: "colDateEnd", presets: PAST_PRESETS },
      { kind: "options", key: "shipMethod", options: SHIPPING_METHODS.map((value) => ({ value })) },
    ],
  ],
  quickOptions: GROUP_LABELS.map(groupOption),
  withoutPills: (search) => {
    const shownByPills = new Set(inPressedGroups(search.category));
    return {
      ...search,
      ...orNone((search.category ?? []).filter((category) => !shownByPills.has(category))),
    };
  },
  withoutChip: (search, cleared) =>
    "category" in cleared ? { ...cleared, ...orNone(inPressedGroups(search.category)) } : cleared,
};
