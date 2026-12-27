import type { ReactElement } from "react";
import { Link } from "@tanstack/react-router";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { getDateOnlyMonthBounds } from "@myakiba/utils/date-only";
import { CostBreakdown } from "@/components/dashboard/cost-breakdown";
import OrderKanban from "@/components/dashboard/order-kanban";
import { ReleaseCalendar } from "@/components/dashboard/release-calendar";
import { ShopBreakdown } from "@/components/dashboard/shop-breakdown";
import { DashboardBoard, DashboardPanels } from "@/components/dashboard/tab-layout";
import { KPICard, KPIGroup } from "@/components/ui/kpi-card";
import type { DateFormat, Currency } from "@myakiba/contracts/shared/types";
import { LoadError } from "@/components/page-states";
import { MONTH_NAMES } from "@/lib/date-display";
import type { MonthlyData } from "@/queries/dashboard";

interface MonthlyTabProps {
  readonly data: MonthlyData | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly error: Error | null;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly month: number;
  readonly year: number;
}

export function MonthlyTab({
  data,
  isLoading,
  isError,
  error,
  currency,
  locale,
  dateFormat,
  month,
  year,
}: MonthlyTabProps): ReactElement {
  if (isError) {
    return <LoadError title="Couldn't load this month" error={error} />;
  }

  const {
    itemCount,
    orderCount,
    unpaidOrderCount,
    paidAmount,
    unpaidAmount,
    shopBreakdown,
    costBreakdown,
    orders,
    columnTotals,
  } = data ?? {
    itemCount: 0,
    orderCount: 0,
    unpaidOrderCount: 0,
    paidAmount: 0,
    unpaidAmount: 0,
    shopBreakdown: [],
    costBreakdown: { items: 0, shipping: 0, taxes: 0, duties: 0, tariffs: 0, miscFees: 0 },
    orders: [],
    columnTotals: { Ordered: 0, Shipped: 0, Owned: 0 },
  };
  const { start, end } = getDateOnlyMonthBounds(year, month);
  const monthName = MONTH_NAMES[month - 1] ?? "";
  const releasing = { releaseDateStart: start, releaseDateEnd: end };

  return (
    <>
      <KPIGroup>
        <KPICard title="Total Items" value={itemCount} isLoading={isLoading} />
        <KPICard
          title="Total Orders"
          value={orderCount}
          isLoading={isLoading}
          opens={{ page: "Orders", link: <Link to="/orders" search={releasing} /> }}
        />
        <KPICard
          title="Paid Costs"
          value={formatCurrencyFromMinorUnits(paidAmount, currency, locale)}
          isLoading={isLoading}
          opens={{
            page: "Orders",
            link: <Link to="/orders" search={{ paid: true, ...releasing }} />,
          }}
        />
        <KPICard
          title="Unpaid Costs"
          value={formatCurrencyFromMinorUnits(unpaidAmount, currency, locale)}
          subvalueTitle={unpaidOrderCount === 1 ? "order" : "orders"}
          subvalue={unpaidOrderCount}
          isLoading={isLoading}
          opens={{
            page: "Orders",
            link: <Link to="/orders" search={{ paid: false, ...releasing }} />,
          }}
        />
      </KPIGroup>
      <DashboardPanels>
        <ShopBreakdown
          data={shopBreakdown}
          currency={currency}
          locale={locale}
          isLoading={isLoading}
        />
        <CostBreakdown
          data={costBreakdown}
          currency={currency}
          locale={locale}
          isLoading={isLoading}
        />
        <ReleaseCalendar currency={currency} month={month} year={year} />
      </DashboardPanels>
      <DashboardBoard title={`Orders in ${monthName}`} isLoading={isLoading}>
        <OrderKanban
          orders={orders}
          columnTotals={columnTotals}
          ordersPages={{
            Ordered: { status: ["Ordered"], ...releasing },
            Shipped: { status: ["Shipped"], ...releasing },
            Owned: { status: ["Owned"], colDateStart: start, colDateEnd: end },
          }}
          scopes={{
            Ordered: `Releasing in ${monthName}`,
            Shipped: `Releasing in ${monthName}`,
            Owned: `Collected in ${monthName}`,
          }}
          isLoading={isLoading}
          currency={currency}
          dateFormat={dateFormat}
        />
      </DashboardBoard>
    </>
  );
}
