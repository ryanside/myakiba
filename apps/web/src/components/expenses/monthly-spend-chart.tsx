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

const monthDate = (month: string) => parseISO(`${month}-01`);

export function MonthlySpendChart({
  label,
  months,
  isLoading,
  emptyMessage,
  currency,
  locale,
}: {
  readonly label: string;
  readonly months: readonly MonthSpend[];
  readonly isLoading: boolean;
  readonly emptyMessage: string;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const isEmpty = !isLoading && months.every((month) => month.spend === 0);
  const oneYear = new Set(months.map((month) => month.month.slice(0, 4))).size <= 1;
  const money = (value: number, compact = false) =>
    formatCurrencyFromMinorUnits(value, currency, locale, { compact });

  return (
    <Frame spacing="sm" className="h-[280px]" aria-label={label} role="figure">
      <FramePanel className="flex min-h-0 flex-1 flex-col">
        {isEmpty ? (
          <p className="animate-data-in m-auto text-sm text-muted-foreground">{emptyMessage}</p>
        ) : (
          <EvilBarChart data={months} config={config} isLoading={isLoading} className="h-full">
            <EvilBarChart.Grid />
            <EvilBarChart.XAxis
              dataKey="month"
              tickFormatter={(month: string) =>
                format(monthDate(month), oneYear ? "MMM" : "MMM yy")
              }
            />
            <EvilBarChart.YAxis tickFormatter={(value) => money(Number(value), true)} />
            {isLoading ? null : (
              <ChartTooltip
                cursor={false}
                content={
                  <ChartTooltipContent
                    hideIndicator
                    labelFormatter={(month) => format(monthDate(String(month)), "MMM yyyy")}
                    formatter={(value) => money(Number(value))}
                  />
                }
              />
            )}
            <EvilBarChart.Bar dataKey="spend" variant="gradient" />
          </EvilBarChart>
        )}
      </FramePanel>
    </Frame>
  );
}
