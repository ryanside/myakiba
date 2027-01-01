import type {
  AnalyticsSectionFilters,
  AnalyticsSectionItemsFilters,
  AnalyticsSectionRelationshipsFilters,
} from "@myakiba/contracts/analytics/schema";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import type { AnalyticsSection } from "@myakiba/contracts/shared/types";
import {
  getAnalytics,
  getAnalyticsSection,
  getAnalyticsSectionItems,
  getAnalyticsSectionRelationships,
} from "@/queries/analytics";
import type { AnalyticsSectionData, AnalyticsSectionRow } from "@/queries/analytics";
import { rootedInfiniteRead, rootedRead, shiftedBy } from "../client";
import { KEPT_FOR_BACK_MS } from "../ordered-list";

type InSection<Filters> = { readonly sectionName: AnalyticsSection; readonly filters: Filters };

export const sectionRowId = ({ id, name }: AnalyticsSectionRow): string => id ?? name;

export const analytics = {
  overview: rootedRead("analytics", {
    key: () => ["analytics"] as const,
    load: getAnalytics,
    staleTime: 1000 * 60 * 5,
    retry: false,
  }),
  section: rootedInfiniteRead("analytics", {
    key: ({ sectionName, filters }: InSection<AnalyticsSectionFilters>) =>
      ["analytics", "section", sectionName, filters] as const,
    loadPage: ({ sectionName, filters }, offset) =>
      getAnalyticsSection(sectionName, filters, offset),
    nextOffset: (lastPage, _allPages, lastOffset) => {
      const nextOffset = lastOffset + DEFAULT_LIMIT;
      return nextOffset < lastPage.totalCount ? nextOffset : undefined;
    },
    hasShifted: shiftedBy(({ rows }: AnalyticsSectionData) => rows.map(sectionRowId)),
    staleTime: 1000 * 60 * 5,
    gcTime: KEPT_FOR_BACK_MS,
    retry: false,
    keepPrevious: () => true,
  }),
  sectionItems: rootedRead("analytics", {
    key: ({ sectionName, filters }: InSection<Required<AnalyticsSectionItemsFilters>>) =>
      [
        "analytics",
        "section-items",
        sectionName,
        filters.match,
        filters.limit,
        filters.offset,
      ] as const,
    load: ({ sectionName, filters }) => getAnalyticsSectionItems(sectionName, filters),
    keepPrevious: () => true,
    staleTime: 30_000,
  }),
  sectionRelationships: rootedRead("analytics", {
    key: ({ sectionName, filters }: InSection<Required<AnalyticsSectionRelationshipsFilters>>) =>
      [
        "analytics",
        "section-relationships",
        sectionName,
        filters.match,
        filters.relatedSection,
        filters.limit,
        filters.offset,
      ] as const,
    load: ({ sectionName, filters }) => getAnalyticsSectionRelationships(sectionName, filters),
    keepPrevious: (previousData, { filters }) => previousData.section === filters.relatedSection,
    staleTime: 30_000,
    retry: false,
  }),
};
