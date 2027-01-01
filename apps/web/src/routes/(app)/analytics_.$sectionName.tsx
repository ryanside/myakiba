import type { ReactNode } from "react";
import { useCallback, useMemo } from "react";
import { createFileRoute, notFound } from "@tanstack/react-router";
import {
  preload,
  preloadPage,
  useLoadMore,
  useRootedInfiniteRead,
  withoutRepeats,
} from "@/data/client";
import { analytics, sectionRowId } from "@/data/resources/analytics";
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
import { SearchIcon } from "@/components/icons/search-icon";
import { SectionTable } from "@/components/analytics/section-table";
import { SectionShell } from "@/components/analytics/section";
import { sectionGradientColor, sectionLabel } from "@/components/analytics/section-utils";
import { DebouncedInput } from "@/components/debounced-input";
import { InfiniteListStatus } from "@/components/lists/infinite-list-status";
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
  const { search, sort, order } = sectionInput.filters;

  const sectionQuery = useRootedInfiniteRead(analytics.section, sectionInput);
  const {
    data,
    isPending,
    isLoadingError,
    error,
    isRefetching,
    isRefetchError,
    hasNextPage,
    isFetchingNextPage,
    isFetchNextPageError,
  } = sectionQuery;
  const loadMore = useLoadMore(sectionQuery);
  const rows = useMemo(
    () => withoutRepeats(data?.pages.flatMap((page) => page.rows) ?? [], sectionRowId),
    [data?.pages],
  );
  const sectionKpis = data?.pages.at(-1)?.kpis;

  const handleSearchChange = useCallback(
    (value: string) => {
      setFilters({ search: value || undefined });
    },
    [setFilters],
  );

  const handleSortChange = useCallback(
    (
      nextSort: AnalyticsSectionSort | undefined,
      nextOrder: AnalyticsSectionSortOrder | undefined,
    ) => {
      setFilters({ sort: nextSort, order: nextOrder });
    },
    [setFilters],
  );

  const label = sectionLabel(sectionName);
  const gradientColor = sectionGradientColor(sectionName);
  const isLoading = isPending || isRefetching;

  const kpis = sectionKpis
    ? [
        { label: KPI_LABELS[0], value: String(sectionKpis.uniqueCount) },
        { label: KPI_LABELS[1], value: String(sectionKpis.totalItemCount) },
        {
          label: KPI_LABELS[2],
          value: formatCurrencyFromMinorUnits(sectionKpis.totalSpent, currency, locale),
        },
        {
          label: KPI_LABELS[3],
          value: formatCurrencyFromMinorUnits(sectionKpis.averageSpent, currency, locale),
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
              <div
                key={kpi.label}
                className="text-md text-muted-foreground font-orbitron lowercase max-sm:flex max-sm:flex-col"
              >
                <span>{kpi.label}: </span>
                {isPending ? (
                  <Skeleton className="inline-block h-5 w-16 align-middle max-sm:my-0.5" />
                ) : (
                  <span className="animate-data-in font-medium text-foreground">{kpi.value}</span>
                )}
              </div>
            ))}
          </div>

          <SectionShell gradientColor={gradientColor} className="space-y-4">
            <div className="relative flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <h3 className="text-sm font-medium font-orbitron lowercase">All {label}</h3>
              <div className="relative w-full sm:w-64">
                <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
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
                rows={rows}
                sectionName={sectionName}
                pageSize={DEFAULT_LIMIT}
                isLoading={isLoading}
                sort={sort}
                order={order}
                onSortChange={handleSortChange}
              />
            </div>

            <InfiniteListStatus
              hasNextPage={hasNextPage}
              isFetchingNextPage={isFetchingNextPage}
              isFetchNextPageError={isFetchNextPageError || isRefetchError}
              disabled={isRefetching}
              onLoadMore={loadMore}
            />
          </SectionShell>
        </>
      )}
    </div>
  );
}
