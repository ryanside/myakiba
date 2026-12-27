import type { ReactNode } from "react";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { BreakdownChart } from "@/components/breakdown-chart";
import { CHART_COLORS } from "@/lib/chart-colors";
import { ExpensePanel } from "@/components/expenses/dashboard-shell";
import type { ExpensesOrdersResponse } from "@/queries/expenses";

const COST_COLORS = {
  orderItems: CHART_COLORS[0],
  shipping: CHART_COLORS[1],
  taxes: CHART_COLORS[2],
  duties: CHART_COLORS[3],
  tariffs: CHART_COLORS[4],
  misc: CHART_COLORS[5],
} as const;

export function Breakdown({
  data,
  isLoading,
  currency,
  locale,
}: {
  readonly data: ExpensesOrdersResponse | undefined;
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const entries = (data?.breakdown ?? []).map((entry) => ({
    ...entry,
    id: entry.key,
    color: COST_COLORS[entry.key],
  }));
  return (
    <ExpensePanel
      title="Spend by cost type"
      className="min-h-80 max-lg:order-first"
      panelClassName="flex flex-col gap-3"
    >
      <BreakdownChart data={entries} isLoading={isLoading} emptyMessage="No paid order costs.">
        {({ item, rowProps, markerProps }) => (
          <div {...rowProps}>
            <div {...markerProps} />
            <span className="text-sm">{item.label}</span>
            <span className="text-xs tabular-nums text-muted-foreground">
              {item.percentage.toFixed(1)}%
            </span>
            <span className="ml-auto shrink-0 text-sm font-medium tabular-nums">
              {formatCurrencyFromMinorUnits(item.value, currency, locale)}
            </span>
          </div>
        )}
      </BreakdownChart>
    </ExpensePanel>
  );
}
