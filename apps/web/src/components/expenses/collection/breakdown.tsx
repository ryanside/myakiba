import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { BreakdownChart } from "@/components/breakdown-chart";
import { ExpensePanel } from "@/components/expenses/dashboard-shell";
import { getCategoryColor } from "@/lib/category-colors";
import type { ExpensesCollectionResponse } from "@/queries/expenses";

export function Breakdown({
  data,
  filters,
  isLoading,
  currency,
  locale,
}: {
  readonly data: ExpensesCollectionResponse | undefined;
  readonly filters: ExpenseFilters;
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  const entries = (data?.breakdown ?? []).map((entry) => ({
    ...entry,
    id: entry.category,
    label: entry.category,
    color: getCategoryColor(entry.category),
  }));
  return (
    <ExpensePanel
      title="Spend by category"
      className="min-h-80 max-lg:order-first"
      panelClassName="flex flex-col gap-3"
    >
      <BreakdownChart
        data={entries}
        isLoading={isLoading}
        emptyMessage="No collection items."
        variant="scrollable"
      >
        {({ item, rowProps, markerProps }) => (
          <Link
            to="/collection"
            search={{
              category: [item.category],
              shop: filters.shop,
              expenseDateStart: filters.dateStart,
              expenseDateEnd: filters.dateEnd,
            }}
            {...rowProps}
          >
            <div {...markerProps} />
            <span className="truncate text-sm">{item.label}</span>
            <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
              {item.count}
            </span>
            <span className="ml-auto shrink-0 text-sm font-medium tabular-nums">
              {formatCurrencyFromMinorUnits(item.spend, currency, locale)}
            </span>
          </Link>
        )}
      </BreakdownChart>
    </ExpensePanel>
  );
}
