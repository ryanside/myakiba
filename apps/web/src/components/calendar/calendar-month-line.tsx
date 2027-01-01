import type { ReactNode } from "react";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Skeleton } from "@/components/ui/skeleton";
import type { CalendarMoney } from "@/queries/calendar";

interface CalendarMonthLineProps {
  readonly money: CalendarMoney | undefined;
  readonly isPending: boolean;
  readonly emptyText: string | null;
  readonly currency: Currency;
  readonly locale: string;
}

export function CalendarMonthLine({
  money,
  isPending,
  emptyText,
  currency,
  locale,
}: CalendarMonthLineProps): ReactNode {
  if (isPending) return <Skeleton className="h-5 w-64 max-w-full" />;
  if (!money || money.orderCount === 0) {
    return <p className="animate-data-in h-5 text-sm text-muted-foreground">{emptyText}</p>;
  }
  const amount = (minorUnits: number) => formatCurrencyFromMinorUnits(minorUnits, currency, locale);
  return (
    <div className="@container">
      <dl className="animate-data-in flex h-5 gap-x-3 text-sm whitespace-nowrap @sm:gap-x-4">
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">
            <span className="@max-sm:sr-only">Order </span>Total
          </dt>
          <dd className="font-medium tabular-nums">{amount(money.orderTotal)}</dd>
        </div>
        <div className="flex gap-1.5">
          <dt className="text-muted-foreground">
            Unpaid<span className="@max-sm:sr-only"> Costs</span>
          </dt>
          <dd className="font-medium tabular-nums">{amount(money.unpaidCosts)}</dd>
        </div>
      </dl>
    </div>
  );
}
