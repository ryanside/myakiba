import type { Page } from "@myakiba/contracts/shared/pagination";
import type { AnalyticsSection } from "@myakiba/contracts/shared/types";

export type AnalyticsSectionRow = {
  readonly id: string | null;
  readonly name: string;
  readonly itemCount: number;
  readonly totalSpent: number;
};

type AnalyticsSectionKpis = {
  readonly uniqueCount: number;
  readonly totalItemCount: number;
  readonly totalSpent: number;
  readonly averageSpent: number;
};

export type AnalyticsSectionResult = {
  readonly rows: readonly AnalyticsSectionRow[];
  readonly kpis: AnalyticsSectionKpis;
  readonly totalCount: number;
};

export type AnalyticsSectionItem = {
  readonly id: string;
  readonly externalId: number | null;
  readonly title: string;
  readonly image: string | null;
};

export type AnalyticsSectionItemsResult = Page<AnalyticsSectionItem>;

export type AnalyticsSectionRelationshipPreviewItem = {
  readonly id: string;
  readonly externalId: number | null;
  readonly title: string;
  readonly image: string;
};

export type AnalyticsSectionRelationshipValue = {
  readonly id: string | null;
  readonly name: string;
  readonly itemCount: number;
  readonly previewItems: readonly AnalyticsSectionRelationshipPreviewItem[];
};

export type AnalyticsSectionRelationshipsResult = Page<AnalyticsSectionRelationshipValue> & {
  readonly section: AnalyticsSection;
};

export type EntrySection = Exclude<AnalyticsSection, "shops" | "scales">;
