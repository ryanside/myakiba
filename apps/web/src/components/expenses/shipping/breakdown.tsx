import { useMemo } from "react";
import type { ReactNode } from "react";
import type { ExpensesShippingResponse } from "@myakiba/contracts/expenses/schema";
import { SHIPPING_METHODS } from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { BreakdownChart } from "@/components/breakdown-chart";
import { EXPENSE_CHART_COLORS } from "@/components/expenses/chart-utils";
import { ExpensePanel } from "@/components/expenses/dashboard-shell";
import { cn } from "@/lib/utils";

export function Breakdown({
  data,
  isLoading,
  isError,
  currency,
  locale,
}: {
  readonly data: ExpensesShippingResponse | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const entries = useMemo(
    () =>
      (data?.breakdown ?? []).map((entry) => ({
        ...entry,
        id: entry.method,
        label: entry.method,
        color:
          EXPENSE_CHART_COLORS[SHIPPING_METHODS.indexOf(entry.method)] ?? EXPENSE_CHART_COLORS[0],
      })),
    [data?.breakdown],
  );
  return (
    <ExpensePanel title="Spend by method" className="min-h-80" panelClassName="flex flex-col gap-3">
      <BreakdownChart
        data={entries}
        isLoading={isLoading}
        isError={isError}
        emptyMessage="No shipping spend."
        variant="scrollable"
      >
        {({ item, rowProps, markerProps }) => (
          <div {...rowProps} className={cn(rowProps.className, "items-start")}>
            <div {...markerProps} className={cn(markerProps.className, "mt-0.5")} />
            <div className="flex min-w-0 flex-col">
              <div className="flex items-center gap-2.5">
                <span className="truncate text-sm">{item.label}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {item.percentage.toFixed(1)}%
                </span>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">
                {item.orderCount === 1
                  ? "1 order"
                  : `${item.orderCount} orders, ${formatCurrencyFromMinorUnits(item.averageShipping, currency, locale)} per order`}
              </span>
            </div>
            <span className="ml-auto shrink-0 text-sm font-medium tabular-nums">
              {formatCurrencyFromMinorUnits(item.spend, currency, locale)}
            </span>
          </div>
        )}
      </BreakdownChart>
    </ExpensePanel>
  );
}
