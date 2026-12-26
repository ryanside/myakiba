import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type {
  ExpenseFilters,
  ExpensesCollectionResponse,
} from "@myakiba/contracts/expenses/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { KpiStrip } from "@/components/expenses/dashboard-shell";
import { MonthlySpendChart } from "@/components/expenses/monthly-spend-chart";
import type { OpenYear } from "@/components/expenses/monthly-spend-chart";
import { ShopTable } from "@/components/expenses/shop-table";
import { Breakdown } from "./breakdown";

export default function CollectionTab({
  data,
  isLoading,
  isError,
  filters,
  currency,
  locale,
  dateFormat,
  onOpenYear,
}: {
  readonly data: ExpensesCollectionResponse | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly filters: ExpenseFilters;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onOpenYear: OpenYear;
}): ReactNode {
  const collectionSearch = {
    shop: filters.shop,
    expenseDateStart: filters.dateStart,
    expenseDateEnd: filters.dateEnd,
  } satisfies CollectionFilters;

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        isLoading={isLoading}
        items={[
          {
            title: "Collection Spend",
            value: formatCurrencyFromMinorUnits(data?.summary.spend ?? 0, currency, locale),
          },
          {
            title: "Collection Items",
            value: (
              <Link to="/collection" search={collectionSearch} className="hover:underline">
                {data?.kpis.itemCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Average Item Cost",
            value: (
              <Link to="/collection" search={collectionSearch} className="hover:underline">
                {formatCurrencyFromMinorUnits(data?.kpis.averageItemCost ?? 0, currency, locale)}
              </Link>
            ),
          },
          {
            title: "Shops",
            value: (
              <Link to="/collection" search={collectionSearch} className="hover:underline">
                {data?.kpis.shopCount ?? 0}
              </Link>
            ),
          },
        ]}
      />
      <MonthlySpendChart
        subject="Collection Spend"
        months={data?.months ?? []}
        allTime={!filters.dateStart}
        isLoading={isLoading}
        emptyMessage="No dated Collection Spend."
        currency={currency}
        locale={locale}
        onOpenYear={onOpenYear}
      />
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ShopTable
            scope="collection"
            filters={filters}
            currency={currency}
            locale={locale}
            dateFormat={dateFormat}
          />
        </div>
        <Breakdown
          data={data}
          filters={filters}
          isLoading={isLoading}
          isError={isError}
          currency={currency}
          locale={locale}
        />
      </div>
    </div>
  );
}
