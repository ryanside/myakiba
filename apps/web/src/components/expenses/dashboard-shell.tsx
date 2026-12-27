import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExpenseFilters } from "@myakiba/contracts/expenses/schema";
import type { Currency } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { Frame, FrameHeader, FramePanel, FrameTitle } from "@/components/reui/frame";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { ExpensesOrdersResponse } from "@/queries/expenses";

export function ExpensePanel({
  title,
  children,
  className,
  panelClassName,
  headerAction,
}: {
  readonly title: string;
  readonly children: ReactNode;
  readonly className?: string;
  readonly panelClassName?: string;
  readonly headerAction?: ReactNode;
}): ReactNode {
  return (
    <Frame className={className}>
      <FrameHeader
        className={cn(
          "gap-2 sm:flex-row sm:items-center sm:justify-between",
          headerAction && "py-1",
        )}
      >
        <FrameTitle className="text-base">{title}</FrameTitle>
        {headerAction}
      </FrameHeader>
      <FramePanel className={panelClassName}>{children}</FramePanel>
    </Frame>
  );
}

export function SpendHeadline({
  headline,
  shop,
  isLoading,
  currency,
  locale,
}: {
  readonly headline: ExpensesOrdersResponse["headline"] | undefined;
  readonly shop: ExpenseFilters["shop"];
  readonly isLoading: boolean;
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  return (
    <div className="flex flex-col gap-1" aria-busy={isLoading}>
      <p className="eyebrow">Spend</p>
      {isLoading ? (
        <Skeleton className="my-1 h-8 w-48" />
      ) : (
        <p className="display animate-data-in text-4xl font-medium tabular-nums">
          {formatCurrencyFromMinorUnits(headline?.spend ?? 0, currency, locale)}
        </p>
      )}
      {/* The note's room is kept with or without it, so the page below stays put when it comes. */}
      <div className="min-h-8 text-xs sm:min-h-4">
        {headline ? (
          <UndatedSpendNote
            undatedSpend={headline.undatedSpend}
            shop={shop}
            currency={currency}
            locale={locale}
          />
        ) : null}
      </div>
    </div>
  );
}

function UndatedSpendNote({
  undatedSpend: { orders, items },
  shop,
  currency,
  locale,
}: {
  readonly undatedSpend: ExpensesOrdersResponse["headline"]["undatedSpend"];
  readonly shop: ExpenseFilters["shop"];
  readonly currency: Currency;
  readonly locale: string;
}): ReactNode {
  if (orders <= 0 && items <= 0) return null;
  return (
    <p className="animate-data-in text-xs text-muted-foreground tabular-nums">
      {orders > 0 ? (
        <Link
          to="/orders"
          search={{ paid: true, undated: true, shop }}
          className="underline underline-offset-3 hover:text-foreground"
        >
          {formatCurrencyFromMinorUnits(orders, currency, locale)} in Orders
        </Link>
      ) : null}
      {orders > 0 && items > 0 ? " and " : null}
      {items > 0 ? (
        <Link
          to="/collection"
          search={{ undated: true, shop }}
          className="underline underline-offset-3 hover:text-foreground"
        >
          {formatCurrencyFromMinorUnits(items, currency, locale)} in Collection
        </Link>
      ) : null}{" "}
      not included (no date)
    </p>
  );
}

export function KpiStrip({
  items,
  isLoading,
}: {
  readonly items: readonly {
    readonly title: string;
    readonly value: ReactNode;
  }[];
  readonly isLoading: boolean;
}): ReactNode {
  return (
    <Frame className="@container" aria-busy={isLoading}>
      {/* The tab with the most figures fills three rows, so every tab keeps three until all fit in one. */}
      <FramePanel className="grid grid-cols-2 grid-rows-3 gap-x-10 gap-y-3 pt-0 @3xl:flex @3xl:gap-10">
        {items.map((item) => (
          <div key={item.title} className="flex min-w-0 flex-1 flex-col gap-0.5">
            <p className="text-xs text-muted-foreground">{item.title}</p>
            {isLoading ? (
              <Skeleton className="my-1 h-4 w-16" />
            ) : (
              <p className="animate-data-in text-base font-medium tabular-nums">{item.value}</p>
            )}
          </div>
        ))}
      </FramePanel>
    </Frame>
  );
}
