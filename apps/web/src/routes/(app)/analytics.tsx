import type { ComponentProps, ReactNode } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { preload, preloadPage, useRead } from "@/data/client";
import { analytics as analyticsResource } from "@/data/resources/analytics";
import { ENTRY_CATEGORIES } from "@myakiba/contracts/shared/constants";
import { LeaderboardTable } from "@/components/analytics/leaderboard-table";
import { Section } from "@/components/analytics/section";
import { sectionGradientColor } from "@/components/analytics/section-utils";
import { shownMessageOf } from "@/data/api";

const ENTRY_LEADERBOARD_COLUMNS = ["name", "itemCount", "totalSpent"] as const;
const SHOP_LEADERBOARD_COLUMNS = ["shop", "itemCount", "totalSpent"] as const;
const SCALE_LEADERBOARD_COLUMNS = ["scale", "itemCount", "totalSpent"] as const;

const PLACEHOLDER_ENTRIES = ENTRY_CATEGORIES.map((category) => ({
  category,
  uniqueOwned: 0,
  topByCount: [],
  topBySpend: [],
}));

export const Route = createFileRoute("/(app)/analytics")({
  loader: ({ context: { queryClient }, cause }) =>
    preloadPage(cause, () => [preload(queryClient, analyticsResource.overview)]),
  component: RouteComponent,
  head: () => ({
    meta: [
      {
        name: "description",
        content: "your analytics",
      },
      {
        title: "Analytics - myakiba",
      },
    ],
  }),
});

function AnalyticsPage({ children }: { readonly children: ReactNode }): ReactNode {
  return (
    <div className="flex flex-col gap-4 mx-auto max-w-[88rem]">
      <div className="flex flex-col gap-2 mb-2">
        <div className="flex flex-row items-start gap-4">
          <h1 className="text-2xl font-orbitron font-medium">
            analytics
            <span className="hidden sm:inline"> ⭑.ᐟ</span>
          </h1>
        </div>
      </div>
      {children}
    </div>
  );
}

type LeaderboardRow = Parameters<typeof LeaderboardTable>[0]["rows"][number];

function Leaderboards<TRow extends LeaderboardRow>({
  className,
  section,
  ...table
}: Omit<ComponentProps<typeof LeaderboardTable<TRow>>, "rows" | "rankedBy"> & {
  readonly className: string;
  readonly section: { readonly topByCount: readonly TRow[]; readonly topBySpend: readonly TRow[] };
}): ReactNode {
  return (
    <div className={className}>
      <div className="space-y-1">
        <h4 className="text-xs font-medium text-muted-foreground">Top by Count</h4>
        <LeaderboardTable {...table} rankedBy="itemCount" rows={section.topByCount} />
      </div>
      <div className="space-y-1">
        <h4 className="text-xs font-medium text-muted-foreground">Top by Spend</h4>
        <LeaderboardTable {...table} rankedBy="totalSpent" rows={section.topBySpend} />
      </div>
    </div>
  );
}

function RouteComponent(): ReactNode {
  const { isPending, isLoadingError, data, error } = useRead(analyticsResource.overview);

  const analytics = data?.analytics;
  const isLoading = isPending;

  if (isLoadingError) {
    return (
      <AnalyticsPage>
        <div className="flex flex-col items-center justify-center h-64 gap-y-4">
          <div className="text-lg font-medium text-destructive">Error: {shownMessageOf(error)}</div>
        </div>
      </AnalyticsPage>
    );
  }

  const entries = analytics?.entries ?? PLACEHOLDER_ENTRIES;
  const shops = analytics?.shops ?? { uniqueOwned: 0, topByCount: [], topBySpend: [] };
  const scales = analytics?.scales ?? { uniqueOwned: 0, topByCount: [], topBySpend: [] };

  return (
    <AnalyticsPage>
      <div className="flex flex-col gap-12">
        {entries.map((entry) => (
          <Section
            key={entry.category}
            title={entry.category}
            uniqueOwned={entry.uniqueOwned}
            gradientColor={sectionGradientColor(entry.category.toLowerCase())}
            isLoading={isLoading}
            link={{
              to: `/analytics/${entry.category.toLowerCase()}`,
              label: `View all ${entry.category}`,
            }}
          >
            <Leaderboards
              className="grid grid-cols-1 xl:grid-cols-2 gap-4"
              section={entry}
              columns={ENTRY_LEADERBOARD_COLUMNS}
              rowIdKey="entryId"
              isLoading={isLoading}
              getRowNavigation={(row) => ({
                to: "/collection",
                search: { entries: [row.entryId] },
              })}
            />
          </Section>
        ))}

        <Section
          title="Shops"
          uniqueOwned={shops.uniqueOwned}
          gradientColor={sectionGradientColor("shops")}
          isLoading={isLoading}
          link={{ to: "/analytics/shops", label: "View all shops" }}
        >
          <Leaderboards
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
            section={shops}
            columns={SHOP_LEADERBOARD_COLUMNS}
            rowIdKey="shop"
            isLoading={isLoading}
            getRowNavigation={(row) =>
              row.shop ? { to: "/collection", search: { shop: [row.shop] } } : undefined
            }
          />
        </Section>

        <Section
          title="Scales"
          uniqueOwned={scales.uniqueOwned}
          gradientColor={sectionGradientColor("scales")}
          isLoading={isLoading}
          link={{ to: "/analytics/scales", label: "View all scales" }}
        >
          <Leaderboards
            className="grid grid-cols-1 md:grid-cols-2 gap-4"
            section={scales}
            columns={SCALE_LEADERBOARD_COLUMNS}
            rowIdKey="scale"
            isLoading={isLoading}
            getRowNavigation={(row) =>
              row.scale
                ? { to: "/collection", search: { scale: [row.scale], category: ["Prepainted"] } }
                : undefined
            }
          />
        </Section>
      </div>
    </AnalyticsPage>
  );
}
