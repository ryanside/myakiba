import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import type { ExpenseFilters, ExpensesOrdersResponse } from "@myakiba/contracts/expenses/schema";
import type { OrderFilters } from "@myakiba/contracts/orders/schema";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { KpiStrip } from "@/components/expenses/dashboard-shell";
import { MonthlySpendChart } from "@/components/expenses/monthly-spend-chart";
import type { OpenYear } from "@/components/expenses/monthly-spend-chart";
import { ShopTable } from "@/components/expenses/shop-table";
import { Breakdown } from "./breakdown";

export default function OrdersTab({
  data,
  isLoading,
  isError,
  filters,
  currency,
  locale,
  dateFormat,
  onOpenYear,
}: {
  readonly data: ExpensesOrdersResponse | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly filters: ExpenseFilters;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly onOpenYear: OpenYear;
}): ReactNode {
  const unpaidValue = formatCurrencyFromMinorUnits(data?.kpis.unpaidCosts ?? 0, currency, locale);
  const paidOrdersSearch = {
    paid: true,
    shop: filters.shop,
    expenseDateStart: filters.dateStart,
    expenseDateEnd: filters.dateEnd,
  } satisfies OrderFilters;
  const ordersHoldingPaidItemsSearch = {
    paidItemsMin: 1,
    shop: filters.shop,
    expenseDateStart: filters.dateStart,
    expenseDateEnd: filters.dateEnd,
  } satisfies OrderFilters;
  const unpaidOrdersSearch = {
    paid: false,
    shop: filters.shop,
  } satisfies OrderFilters;

  return (
    <div className="flex flex-col gap-4">
      <KpiStrip
        isLoading={isLoading}
        items={[
          {
            title: "Order Spend",
            value: formatCurrencyFromMinorUnits(data?.summary.spend ?? 0, currency, locale),
          },
          {
            title: "Paid Orders",
            value: (
              <Link to="/orders" search={paidOrdersSearch} className="hover:underline">
                {data?.kpis.paidOrderCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Order Items",
            value: (
              <Link to="/orders" search={ordersHoldingPaidItemsSearch} className="hover:underline">
                {data?.kpis.orderItemCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Unpaid Orders",
            value: (
              <Link to="/orders" search={unpaidOrdersSearch} className="hover:underline">
                {data?.kpis.unpaidOrderCount ?? 0}
              </Link>
            ),
          },
          {
            title: "Unpaid Costs",
            value: (
              <Link to="/orders" search={unpaidOrdersSearch} className="hover:underline">
                {unpaidValue}
              </Link>
            ),
          },
        ]}
      />
      <MonthlySpendChart
        subject="Order Spend"
        months={data?.months ?? []}
        allTime={!filters.dateStart}
        isLoading={isLoading}
        emptyMessage="No dated Order Spend."
        currency={currency}
        locale={locale}
        onOpenYear={onOpenYear}
      />
      <div className="grid items-start gap-x-10 gap-y-6 lg:grid-cols-3">
        <div className="min-w-0 lg:col-span-2">
          <ShopTable
            scope="orders"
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
