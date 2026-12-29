import type { ReactNode } from "react";
import { useCallback } from "react";
import { createFileRoute, notFound, stripSearchParams } from "@tanstack/react-router";
import { preload, preloadPage, useRead } from "@/data/client";
import { analytics } from "@/data/resources/analytics";
import { DEFAULT_LIMIT } from "@myakiba/contracts/shared/constants";
import {
  analyticsSectionSchema,
  analyticsSectionSearchSchema,
} from "@myakiba/contracts/analytics/schema";
import type {
  AnalyticsSectionFilters,
  AnalyticsSectionSort,
  AnalyticsSectionSortOrder,
} from "@myakiba/contracts/analytics/schema";
import Search01Icon from "@hugeicons/core-free-icons/Search01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { SectionTable } from "@/components/analytics/section-table";
import { SectionShell } from "@/components/analytics/section";
import { sectionGradientColor, sectionLabel } from "@/components/analytics/section-utils";
import { DebouncedInput } from "@/components/debounced-input";
import { DataTablePagination, pageRange } from "@/components/data-table/data-table-pagination";
import { BackLink } from "@/components/ui/back-link";
import { Skeleton } from "@/components/ui/skeleton";
import { useFilters } from "@/hooks/use-filters";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { shownMessageOf } from "@/data/api";
import { readSearch } from "@/lib/read-search";

const KPI_LABELS = ["Unique", "Total Items", "Total Spent", "Avg. Spent"] as const;

function sectionInputOf(sectionName: string, search: AnalyticsSectionFilters) {
  return {
    sectionName: analyticsSectionSchema.parse(sectionName),
    filters: {
      search: search.search ?? "",
      limit: search.limit ?? DEFAULT_LIMIT,
      offset: search.offset ?? 0,
      sort: search.sort,
      order: search.order,
    },
  };
}

export const Route = createFileRoute("/(app)/analytics_/$sectionName")({
  validateSearch: (search) => readSearch(analyticsSectionSearchSchema, search),
  loaderDeps: ({ search }) => search,
  loader: ({ context: { queryClient }, cause, params, deps }) =>
    preloadPage(cause, () => [
      preload(queryClient, analytics.section, sectionInputOf(params.sectionName, deps)),
    ]),
  search: {
    middlewares: [stripSearchParams({ limit: DEFAULT_LIMIT, offset: 0 })],
  },
  beforeLoad: ({ params }) => {
    const sectionNameResult = analyticsSectionSchema.safeParse(params.sectionName);

    if (!sectionNameResult.success) {
      throw notFound();
    }
  },
  component: RouteComponent,
  head: ({ params }) => ({
    meta: [
      {
        name: "description",
        content: `Analytics for ${params.sectionName}`,
      },
      {
        title: `${sectionLabel(params.sectionName)} Analytics - myakiba`,
      },
    ],
  }),
});

function RouteComponent(): ReactNode {
  const { currency, locale } = useUserPreferences();
  const { filters, setFilters } = useFilters("/(app)/analytics_/$sectionName");
  const sectionInput = sectionInputOf(Route.useParams().sectionName, filters);
  const { sectionName } = sectionInput;
  const { limit, offset, search, sort, order } = sectionInput.filters;

  const { data, isPending, isLoadingError, error, isFetching } = useRead(
    analytics.section,
    sectionInput,
  );

  const handleSearchChange = useCallback(
    (value: string) => {
      setFilters({ search: value || undefined, offset: 0 });
    },
    [setFilters],
  );

  const handleSortChange = useCallback(
    (
      nextSort: AnalyticsSectionSort | undefined,
      nextOrder: AnalyticsSectionSortOrder | undefined,
    ) => {
      setFilters({ sort: nextSort, order: nextOrder, offset: 0 });
    },
    [setFilters],
  );

  const label = sectionLabel(sectionName);
  const gradientColor = sectionGradientColor(sectionName);
  const isLoading = isPending || isFetching;

  const kpis = data
    ? [
        { label: KPI_LABELS[0], value: String(data.kpis.uniqueCount) },
        { label: KPI_LABELS[1], value: String(data.kpis.totalItemCount) },
        {
          label: KPI_LABELS[2],
          value: formatCurrencyFromMinorUnits(data.kpis.totalSpent, currency, locale),
        },
        {
          label: KPI_LABELS[3],
          value: formatCurrencyFromMinorUnits(data.kpis.averageSpent, currency, locale),
        },
      ]
    : KPI_LABELS.map((kpiLabel) => ({ label: kpiLabel, value: "" }));

  return (
    <div className="flex flex-col gap-6 mx-auto max-w-[88rem]">
      <div className="flex flex-col gap-4">
        <BackLink fallbackTo="/analytics" text="Back" font="orbitron" />
        <h1 className="text-2xl font-orbitron font-medium lowercase">
          {label}
          <span className="hidden sm:inline"> ⭑.ᐟ</span>
        </h1>
      </div>

      {isLoadingError ? (
        <div className="flex flex-col items-center justify-center h-64 gap-y-4">
          <div className="text-lg font-medium text-destructive">Error: {shownMessageOf(error)}</div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-2">
            {kpis.map((kpi) => (
              <p
                key={kpi.label}
                className="text-md text-muted-foreground font-orbitron lowercase max-sm:flex max-sm:flex-col"
              >
                <span>{kpi.label}: </span>
                {isPending ? (
                  <Skeleton className="inline-block h-5 w-16 align-middle max-sm:my-0.5" />
                ) : (
                  <span className="animate-data-in font-medium text-foreground">{kpi.value}</span>
                )}
              </p>
            ))}
          </div>

          <SectionShell gradientColor={gradientColor} className="space-y-4">
            <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <h3 className="text-sm font-medium font-orbitron lowercase">All {label}</h3>
              <div className="relative w-full sm:w-64">
                <HugeiconsIcon
                  icon={Search01Icon}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none"
                />
                <DebouncedInput
                  value={search}
                  onChange={handleSearchChange}
                  placeholder={`Search ${sectionName}...`}
                  className="pl-8 h-8 pointer-fine:text-sm"
                />
              </div>
            </div>

            <div className="relative">
              <SectionTable
                rows={data?.rows ?? []}
                sectionName={sectionName}
                offset={offset}
                pageSize={limit}
                isLoading={isLoading}
                sort={sort}
                order={order}
                onSortChange={handleSortChange}
              />
            </div>

            <div className="relative flex items-center justify-between gap-3 pt-2">
              {data && data.totalCount > 0 ? (
                <p className="text-xs text-muted-foreground tabular-nums whitespace-nowrap shrink-0">
                  Showing {pageRange({ totalCount: data.totalCount, limit, offset })}
                </p>
              ) : null}
              {data ? (
                <DataTablePagination
                  totalCount={data.totalCount}
                  limit={limit}
                  offset={offset}
                  onOffsetChange={(newOffset) =>
                    setFilters({ offset: newOffset }, { resetScroll: true })
                  }
                />
              ) : null}
            </div>
          </SectionShell>
        </>
      )}
    </div>
  );
}
