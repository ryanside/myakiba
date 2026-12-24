import { Link } from "@tanstack/react-router";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { CollectionBreakdown } from "@/components/dashboard/collection-breakdown";
import { BoardSortToggle } from "@/components/dashboard/board-sort-toggle";
import OrderKanban from "@/components/dashboard/order-kanban";
import { OrdersBarChart } from "@/components/dashboard/orders-bar-chart";
import { ReleaseCalendar } from "@/components/dashboard/release-calendar";
import { KPICard, KPIGroup } from "@/components/ui/kpi-card";
import type { DateFormat, Currency } from "@myakiba/contracts/shared/types";
import { LoadError } from "@/components/page-states";
import type { DashboardResponse } from "@/queries/dashboard";

interface OverviewTabProps {
  readonly data: DashboardResponse | undefined;
  readonly isLoading: boolean;
  readonly isError: boolean;
  readonly error: Error | null;
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
}

export function OverviewTab({
  data,
  isLoading,
  isError,
  error,
  currency,
  locale,
  dateFormat,
}: OverviewTabProps) {
  if (isError) {
    return <LoadError title="Couldn't load the dashboard" error={error} />;
  }
  const {
    collectionStats,
    categoriesOwned,
    sort,
    orders,
    columnTotals,
    ordersSummary,
    unpaidOrderCount,
    unpaidCosts,
    monthlyOrders,
  } = data ?? {
    collectionStats: { totalItems: 0, totalSpent: 0 },
    categoriesOwned: [],
    sort: "date" as const,
    orders: [],
    columnTotals: { Ordered: 0, Shipped: 0, Owned: 0 },
    ordersSummary: {
      totalShippingAllTime: 0,
      totalTaxesAllTime: 0,
      totalDutiesAllTime: 0,
      totalTariffsAllTime: 0,
      totalMiscFeesAllTime: 0,
    },
    unpaidOrderCount: 0,
    unpaidCosts: 0,
    monthlyOrders: [],
  };

  const totalSpent =
    collectionStats.totalSpent +
    ordersSummary.totalShippingAllTime +
    ordersSummary.totalTaxesAllTime +
    ordersSummary.totalDutiesAllTime +
    ordersSummary.totalTariffsAllTime +
    ordersSummary.totalMiscFeesAllTime;

  return (
    <>
      <KPIGroup>
        <KPICard
          title="Total Items"
          value={collectionStats.totalItems}
          isLoading={isLoading}
          opens={{ page: "Collection", link: <Link to="/collection" /> }}
        />
        <KPICard
          title="Total Spent"
          value={formatCurrencyFromMinorUnits(totalSpent, currency, locale)}
          isLoading={isLoading}
          opens={{
            page: "Expenses",
            link: <Link to="/expenses" search={{ range: "all-time" }} />,
          }}
        />
        <KPICard
          title="Active Orders"
          value={ordersSummary.totalActiveOrderCount}
          isLoading={isLoading}
          opens={{
            page: "Orders",
            link: <Link to="/orders" search={{ status: ["Ordered", "Shipped"] }} />,
          }}
        />
        <KPICard
          title="Unpaid Costs"
          value={formatCurrencyFromMinorUnits(unpaidCosts, currency, locale)}
          subvalueTitle={unpaidOrderCount === 1 ? "order" : "orders"}
          subvalue={unpaidOrderCount}
          isLoading={isLoading}
          opens={{ page: "Orders", link: <Link to="/orders" search={{ paid: false }} /> }}
        />
      </KPIGroup>
      <div className="mt-2 grid grid-cols-1 gap-x-10 gap-y-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_minmax(0,1fr)]">
        <CollectionBreakdown
          data={categoriesOwned}
          currency={currency}
          locale={locale}
          isLoading={isLoading}
          isError={isError}
        />
        <OrdersBarChart data={monthlyOrders} isLoading={isLoading} />
        <ReleaseCalendar currency={currency} />
      </div>

      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <SectionHeading title="In progress" scope="Active and recently owned" />
          <BoardSortToggle />
        </div>
        <OrderKanban
          sort={sort}
          orders={orders}
          columnTotals={columnTotals}
          ordersPages={{
            Ordered: { status: ["Ordered"] },
            Shipped: { status: ["Shipped"] },
            Owned: { status: ["Owned"] },
          }}
          isLoading={isLoading}
          currency={currency}
          dateFormat={dateFormat}
        />
      </section>
    </>
  );
}

function SectionHeading({ title, scope }: { readonly title: string; readonly scope: string }) {
  return (
    <div className="flex items-baseline gap-2.5">
      <h2 className="text-[1.0625rem] font-medium tracking-tight">{title}</h2>
      <p className="text-sm text-muted-foreground">{scope}</p>
    </div>
  );
}
