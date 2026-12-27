import type { ReactNode } from "react";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Skeleton } from "@/components/ui/skeleton";
import type { CalendarMoney } from "@/queries/calendar";

interface CalendarMonthMoneyProps {
  readonly money: CalendarMoney | undefined;
  readonly isPending: boolean;
  readonly currency: Currency;
  readonly locale: string;
}

export function CalendarMonthMoney({
  money,
  isPending,
  currency,
  locale,
}: CalendarMonthMoneyProps): ReactNode {
  if (isPending) return <Skeleton className="h-5 w-64 max-w-full max-sm:h-11 max-sm:w-40" />;
  if (!money || money.orderCount === 0)
    return <div aria-hidden="true" className="h-5 w-64 max-w-full max-sm:h-11" />;

  return (
    <dl className="animate-data-in flex gap-x-4 gap-y-1 text-sm max-sm:flex-col">
      <Amount label="Order Total" value={money.orderTotal} currency={currency} locale={locale} />
      <Amount label="Unpaid Costs" value={money.unpaidCosts} currency={currency} locale={locale} />
    </dl>
  );
}

function Amount({
  label,
  value,
  currency,
  locale,
}: {
  readonly label: string;
  readonly value: number;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  return (
    <div className="flex gap-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">
        {formatCurrencyFromMinorUnits(value, currency, locale)}
      </dd>
    </div>
  );
}
