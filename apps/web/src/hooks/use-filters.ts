import { useNavigate, useSearch } from "@tanstack/react-router";
import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

export function useFilters<T extends RouteIds<RegisteredRouter["routeTree"]>>(routeId: T) {
  const navigate = useNavigate();
  const filters = useSearch({ from: routeId });

  const setFilters = (partialFilters: Partial<typeof filters>, { resetScroll = false } = {}) =>
    navigate({
      to: ".",
      search: (prev) => ({ ...prev, ...partialFilters }),
      replace: true,
      resetScroll,
    });
  const resetFilters = () => navigate({ to: ".", search: {}, replace: true, resetScroll: false });

  return { filters, setFilters, resetFilters };
}
