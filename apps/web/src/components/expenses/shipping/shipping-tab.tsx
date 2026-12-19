import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExpenseFilters, ExpensesShippingResponse } from "@myakiba/contracts/expenses/schema";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { KpiStrip } from "@/components/expenses/dashboard-shell";
import { MonthlySpendChart } from "@/components/expenses/monthly-spend-chart";
import type { OpenYear } from "@/components/expenses/monthly-spend-chart";
import { ShopTable } from "@/components/expenses/shop-table";
import { Breakdown } from "./breakdown";

export default function ShippingTab({
  data,
  isLoading,
  isError,
  filters,
  currency,
  locale,
  dateFormat,
  onOpenYear,
}: {
  readonly data: ExpensesShippingResponse | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly filters: ExpenseFilters;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onOpenYear: OpenYear;
}): ReactNode {
  const paidOrdersSearch = {
    paid: true,
    shop: filters.shop,
    expenseDateStart: filters.dateStart,
    expenseDateEnd: filters.dateEnd,
  } satisfies OrderFilters;

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        isLoading={isLoading}
        items={[
          {
            title: "Shipping Spend",
            value: formatCurrencyFromMinorUnits(data?.summary.spend ?? 0, currency, locale),
          },
          {
            title: "Paid Shipping",
            value: (
              <Link
                to="/orders"
                search={{ ...paidOrdersSearch, shippingFeeMin: 1 }}
                className="hover:underline"
              >
                {data?.kpis.chargedOrderCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Free Shipping",
            value: (
              <Link
                to="/orders"
                search={{ ...paidOrdersSearch, shippingFeeMax: 0 }}
                className="hover:underline"
              >
                {data?.kpis.freeOrderCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Average per Order",
            value: (
              <Link to="/orders" search={paidOrdersSearch} className="hover:underline">
                {formatCurrencyFromMinorUnits(data?.kpis.averageShipping ?? 0, currency, locale)}
              </Link>
            ),
          },
        ]}
      />
      <MonthlySpendChart
        subject="Shipping Spend"
        months={data?.months ?? []}
        allTime={!filters.dateStart}
        isLoading={isLoading}
        emptyMessage="No dated Shipping Spend."
        currency={currency}
        locale={locale}
        onOpenYear={onOpenYear}
      />
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ShopTable
            scope="shipping"
            filters={filters}
            currency={currency}
            locale={locale}
            dateFormat={dateFormat}
          />
        </div>
        <Breakdown
          data={data}
          isLoading={isLoading}
          isError={isError}
          currency={currency}
          locale={locale}
        />
      </div>
    </div>
  );
}
