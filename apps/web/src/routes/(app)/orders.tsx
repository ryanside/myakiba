import { createFileRoute, stripSearchParams } from "@tanstack/react-router";
import OrdersDataGrid from "@/components/orders/orders-data-grid";
import { ordersPageSearchSchema } from "@myakiba/contracts/orders/schema";
import { KPICard, KPIGroup } from "@/components/ui/kpi-card";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { useOrdersQuery } from "@/hooks/use-orders";
import { preload, preloadPage } from "@/data/client";
import { orders, ordersListInput } from "@/data/resources/orders";
import { readToday } from "@/hooks/use-today";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { readSearch } from "@/lib/read-search";
import { PageHeader } from "@/components/page-header";
import { OrdersQuickFilters } from "@/components/orders/orders-quick-filters";
import { LoadError } from "@/components/page-states";

export const Route = createFileRoute("/(app)/orders")({
  component: RouteComponent,
  validateSearch: (search) => readSearch(ordersPageSearchSchema, search),
  loaderDeps: ({ search }) => search,
  loader: ({ context: { queryClient }, cause, deps }) =>
    preloadPage(cause, () => [
      preload(queryClient, orders.ids, ordersListInput(deps, readToday())),
    ]),
  search: {
    middlewares: [stripSearchParams({ sort: "manual" })],
  },
  head: () => ({
    meta: [
      {
        name: "description",
        content: "your orders",
      },
      {
        title: "Orders - myakiba",
      },
    ],
  }),
});

function RouteComponent() {
  const { currency, locale } = useUserPreferences();
  const { isLoadingError, error, isPending, totalCount, totalSpent, activeOrders, unpaidCosts } =
    useOrdersQuery();

  if (isLoadingError) {
    return (
      <div className="mx-auto flex flex-col gap-8 max-w-[88rem]">
        <PageHeader title="Orders" />
        <LoadError title="Couldn't load your Orders" error={error} />
      </div>
    );
  }

  return (
    <div className="mx-auto flex flex-col gap-8 max-w-[88rem]">
      <PageHeader title="Orders" />
      <KPIGroup>
        <KPICard title="Total Orders" value={totalCount} isLoading={isPending} />
        <KPICard
          title="Order Spend"
          value={formatCurrencyFromMinorUnits(totalSpent, currency, locale)}
          isLoading={isPending}
        />
        <KPICard title="Active Orders" value={activeOrders} isLoading={isPending} />
        <KPICard
          title="Unpaid Costs"
          value={formatCurrencyFromMinorUnits(unpaidCosts, currency, locale)}
          isLoading={isPending}
        />
      </KPIGroup>
      <OrdersQuickFilters />
      <OrdersDataGrid key="orders-data-grid" />
    </div>
  );
}
