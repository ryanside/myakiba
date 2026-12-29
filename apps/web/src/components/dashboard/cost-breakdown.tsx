import { useMemo } from "react";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Skeleton } from "@/components/ui/skeleton";
import type { CostBreakdownData } from "@/queries/dashboard";
import type { Currency } from "@myakiba/contracts/shared/types";
import { BreakdownChart } from "@/components/breakdown-chart";
import { CHART_COLORS } from "@/lib/chart-colors";

interface CostBreakdownProps {
  readonly data: CostBreakdownData;
  readonly currency: Currency;
  readonly locale: string;
  readonly isLoading?: boolean;
}

const COST_CATEGORIES: readonly {
  readonly key: keyof CostBreakdownData;
  readonly label: string;
}[] = [
  { key: "items", label: "Items" },
  { key: "shipping", label: "Shipping" },
  { key: "taxes", label: "Taxes" },
  { key: "duties", label: "Duties" },
  { key: "tariffs", label: "Tariffs" },
  { key: "miscFees", label: "Misc Fees" },
];

interface CostBreakdownEntry {
  readonly amount: number;
  readonly color: string;
  readonly id: keyof CostBreakdownData;
  readonly key: keyof CostBreakdownData;
  readonly label: string;
  readonly percentage: number;
  readonly detail: string;
}

export function CostBreakdown({
  data,
  currency,
  locale,
  isLoading,
}: CostBreakdownProps): React.ReactNode {
  const { total, entries } = useMemo(() => {
    const allEntries = COST_CATEGORIES.map((cat, index) => ({
      ...cat,
      amount: data[cat.key],
      color: CHART_COLORS[index] ?? CHART_COLORS[0],
    }));

    const totalAmount = allEntries.reduce((acc, e) => acc + e.amount, 0);
    const chartEntries: CostBreakdownEntry[] = [];

    for (const e of allEntries) {
      if (e.amount <= 0) {
        continue;
      }

      chartEntries.push({
        ...e,
        id: e.key,
        percentage: totalAmount > 0 ? (e.amount / totalAmount) * 100 : 0,
        detail: formatCurrencyFromMinorUnits(e.amount, currency, locale),
      });
    }

    return {
      total: totalAmount,
      entries: chartEntries,
    };
  }, [currency, data, locale]);

  return (
    <Frame className="min-h-[320px]">
      <FrameHeader>
        {isLoading ? (
          <Skeleton className="h-4 my-1 w-32" />
        ) : (
          <FrameTitle className="animate-data-in text-base font-medium tabular-nums">
            {formatCurrencyFromMinorUnits(total, currency, locale)} total
          </FrameTitle>
        )}
      </FrameHeader>
      <FramePanel className="flex flex-col gap-3">
        <BreakdownChart
          data={entries}
          isLoading={Boolean(isLoading)}
          emptyMessage="No costs this month"
        >
          {({ item, rowProps, markerProps }) => (
            <div {...rowProps}>
              <div {...markerProps} />
              <span className="text-sm text-foreground">{item.label}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {item.percentage.toFixed(1)}%
              </span>
              <span className="ml-auto text-sm tabular-nums font-medium shrink-0">
                {formatCurrencyFromMinorUnits(item.amount, currency, locale)}
              </span>
            </div>
          )}
        </BreakdownChart>
      </FramePanel>
    </Frame>
  );
}
