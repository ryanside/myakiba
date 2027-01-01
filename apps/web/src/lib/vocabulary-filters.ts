import { NO_SCALE } from "@myakiba/contracts/shared/scale";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import { shopName } from "@/lib/shop-name";

type CountedTerm = { readonly value: string; readonly count: number };

type VocabularyFilter = {
  readonly noun: string;
  readonly terms: (vocabulary: VocabularyResponse) => readonly CountedTerm[];
  readonly label?: (value: string) => string;
};

const shopTerms = ({ shops, unassignedShop }: VocabularyResponse) => [
  ...shops,
  { value: "", ...unassignedShop },
];

const VOCABULARY_FILTERS = {
  collectionShops: {
    noun: "shops",
    terms: (saved) => shopTerms(saved).map(({ value, ownedUses }) => ({ value, count: ownedUses })),
    label: shopName,
  },
  orderShops: {
    noun: "shops",
    terms: (saved) => shopTerms(saved).map(({ value, orderUses }) => ({ value, count: orderUses })),
    label: shopName,
  },
  collectionTags: {
    noun: "tags",
    terms: ({ tags }) => tags.map(({ value, ownedUses }) => ({ value, count: ownedUses })),
  },
  collectionScales: {
    noun: "scales",
    terms: ({ scales }) => scales.map(({ value, ownedUses }) => ({ value, count: ownedUses })),
    label: (scale) => (scale === NO_SCALE ? `${NO_SCALE} (non-scale)` : scale),
  },
} satisfies Record<string, VocabularyFilter>;

export type VocabularyList = keyof typeof VOCABULARY_FILTERS;

const filterOf = (list: VocabularyList): VocabularyFilter => VOCABULARY_FILTERS[list];

export const vocabularyNoun = (list: VocabularyList): string => filterOf(list).noun;

export const vocabularyLabel = (list: VocabularyList, value: string): string =>
  filterOf(list).label?.(value) ?? value;

export const vocabularyTerms = (
  list: VocabularyList,
  vocabulary: VocabularyResponse,
): readonly CountedTerm[] =>
  filterOf(list)
    .terms(vocabulary)
    .filter(({ count }) => count > 0)
    .toSorted((a, b) => b.count - a.count);
