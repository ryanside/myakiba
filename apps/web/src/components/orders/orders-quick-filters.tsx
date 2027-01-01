import { ORDERS_FILTERS } from "@/components/orders/orders-filters";
import { QuickFilterChips } from "@/components/quick-filter-chips";
import { useOrdersFilters } from "@/hooks/use-orders";

export function OrdersQuickFilters(): React.ReactElement {
  const { filters, setFilters } = useOrdersFilters();
  return (
    <QuickFilterChips
      options={ORDERS_FILTERS.quickOptions}
      filters={filters}
      toAll={ORDERS_FILTERS.withoutPills}
      setFilters={setFilters}
    />
  );
}
