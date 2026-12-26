import { Result } from "better-result";
import { dataOf } from "@/data/api";
import type { ApiFailure } from "@/data/api";
import { app } from "@/lib/treaty-client";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import type { AnalyticsSection } from "@myakiba/contracts/shared/types";
import type {
  AnalyticsSectionFilters,
  AnalyticsSectionItemsFilters,
  AnalyticsSectionRelationshipsFilters,
} from "@myakiba/contracts/analytics/schema";

export type AnalyticsOverviewResponse = NonNullable<
  Awaited<ReturnType<typeof app.api.analytics.get>>["data"]
>;

type AnalyticsSectionClient = ReturnType<typeof app.api.analytics>;

export type AnalyticsSectionData = NonNullable<
  Awaited<ReturnType<AnalyticsSectionClient["get"]>>["data"]
>["analytics"];
export type AnalyticsSectionRow = AnalyticsSectionData["rows"][number];
export type AnalyticsSectionItemsData = NonNullable<
  Awaited<ReturnType<AnalyticsSectionClient["items"]["get"]>>["data"]
>;

export type AnalyticsSectionRelationshipsData = NonNullable<
  Awaited<ReturnType<AnalyticsSectionClient["relationships"]["get"]>>["data"]
>;
export type AnalyticsSectionRelationshipValue = AnalyticsSectionRelationshipsData["items"][number];
export type AnalyticsSectionRelationshipPreviewItem =
  AnalyticsSectionRelationshipValue["previewItems"][number];

/** Content blockers can reject a request URL that ends in `/events`. */
function getAnalyticsSectionApiPath(sectionName: AnalyticsSection) {
  return sectionName === "events" ? "section-entries" : sectionName;
}

export function getAnalytics(): Promise<Result<AnalyticsOverviewResponse, ApiFailure>> {
  return dataOf(app.api.analytics.get(), "Failed to get analytics");
}

export function getAnalyticsSection(
  sectionName: AnalyticsSection,
  filters: AnalyticsSectionFilters = {},
): Promise<Result<AnalyticsSectionData, ApiFailure>> {
  const apiSectionName = getAnalyticsSectionApiPath(sectionName);
  const search = filters.search?.trim();
  const query = {
    search: search && search.length > 0 ? search : undefined,
    limit: filters.limit ?? DEFAULT_LIMIT,
    offset: filters.offset ?? 0,
    sort: filters.sort,
    order: filters.order,
  };

  return dataOf(
    app.api.analytics({ sectionName: apiSectionName }).get({ query }),
    "Failed to get analytics section",
  ).then(Result.map((data) => data.analytics));
}

export function getAnalyticsSectionItems(
  sectionName: AnalyticsSection,
  query: Required<AnalyticsSectionItemsFilters>,
): Promise<Result<AnalyticsSectionItemsData, ApiFailure>> {
  const apiSectionName = getAnalyticsSectionApiPath(sectionName);
  return dataOf(
    app.api.analytics({ sectionName: apiSectionName }).items.get({ query }),
    "Failed to get analytics section items",
  );
}

export function getAnalyticsSectionRelationships(
  sectionName: AnalyticsSection,
  query: Required<AnalyticsSectionRelationshipsFilters>,
): Promise<Result<AnalyticsSectionRelationshipsData, ApiFailure>> {
  const apiSectionName = getAnalyticsSectionApiPath(sectionName);
  return dataOf(
    app.api.analytics({ sectionName: apiSectionName }).relationships.get({ query }),
    "Failed to get analytics section relationships",
  );
}
