import type { ReactNode } from "react";
import { format, parseISO } from "date-fns";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { EvilBarChart } from "@/components/evilcharts/charts/recharts-bar-chart";
import type { ChartConfig } from "@/components/evilcharts/ui/recharts-chart";
import { ChartTooltip, ChartTooltipContent } from "@/components/evilcharts/ui/recharts-tooltip";
import { Frame, FramePanel } from "@/components/reui/frame";

const config = {
  spend: { label: "Spend", colors: { light: ["var(--chart-1)"] } },
} satisfies ChartConfig;

type MonthSpend = { readonly month: string; readonly spend: number };
type PeriodSpend = { readonly period: string; readonly spend: number };

const monthDate = (month: string) => parseISO(`${month}-01`);

export function spendByYear(months: readonly MonthSpend[]): PeriodSpend[] {
  const years = new Map<string, number>();
  for (const { month, spend } of months) {
    const year = month.slice(0, 4);
    years.set(year, (years.get(year) ?? 0) + spend);
  }
  return [...years].map(([period, spend]) => ({ period, spend }));
}

export function spendChart(months: readonly MonthSpend[], allTime: boolean) {
  const byYear = allTime && months.length > 12;
  const oneYear = new Set(months.map(({ month }) => month.slice(0, 4))).size <= 1;
  const periodLabel = (period: string, pattern: string) =>
    byYear ? period : format(monthDate(period), pattern);
  return {
    byYear,
    bars: byYear
      ? spendByYear(months)
      : months.map(({ month, spend }) => ({ period: month, spend })),
    tick: (period: string) => periodLabel(period, oneYear ? "MMM" : "MMM yy"),
    tooltipLabel: (period: string) => periodLabel(period, "MMM yyyy"),
  };
}

export function MonthlySpendChart({
  subject,
  months,
  allTime,
  isLoading,
  emptyMessage,
  currency,
  locale,
}: {
  readonly subject: string;
  readonly months: readonly MonthSpend[];
  readonly allTime: boolean;
  readonly isLoading: boolean;
  readonly emptyMessage: string;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const isEmpty = !isLoading && months.every((month) => month.spend === 0);
  const { byYear, bars, tick, tooltipLabel } = spendChart(months, allTime);
  const money = (value: number, compact = false) =>
    formatCurrencyFromMinorUnits(value, currency, locale, { compact });

  return (
    <Frame
      spacing="sm"
      className="h-[280px]"
      aria-label={`${subject} by ${byYear ? "year" : "month"}`}
      role="figure"
    >
      <FramePanel className="flex min-h-0 flex-1 flex-col">
        {isEmpty ? (
          <p className="animate-data-in m-auto text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <EvilBarChart data={bars} config={config} isLoading={isLoading} className="h-full">
            <EvilBarChart.Grid />
            <EvilBarChart.XAxis dataKey="period" tickFormatter={tick} />
            <EvilBarChart.YAxis tickFormatter={(value) => money(Number(value), true)} />
            {isLoading ? null : (
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    labelFormatter={(period) => tooltipLabel(String(period))}
                    formatter={(value) => money(Number(value))}
                  />
                }
              />
            )}
            <EvilBarChart.Bar
              dataKey="spend"
              variant="gradient"
              barProps={byYear ? { maxBarSize: 96 } : undefined}
            />
          </EvilBarChart>
        )}
      </FramePanel>
    </Frame>
  );
}
