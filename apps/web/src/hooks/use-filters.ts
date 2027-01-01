import { useNavigate, useSearch } from "@tanstack/react-router";
import type { RegisteredRouter, RouteIds } from "@tanstack/react-router";

type Change<Filters> = Partial<Filters> | ((current: Filters) => Partial<Filters>);

const isFunction = <Filters>(
  change: Change<Filters>,
): change is (current: Filters) => Partial<Filters> => typeof change === "function";

export function useFilters<T extends RouteIds<RegisteredRouter["routeTree"]>>(routeId: T) {
  const navigate = useNavigate();
  const filters = useSearch({ from: routeId });
  type Filters = typeof filters;

  /** Pass a function when the change depends on the filters, so two quick changes both stick. */
  const setFilters = (change: Change<Filters>) =>
    navigate({
      to: ".",
      search: (prev) => ({
        ...prev,
        ...(isFunction(change) ? change(prev as Filters) : change),
      }),
      replace: true,
      resetScroll: false,
    });
  const resetFilters = () => navigate({ to: ".", search: {}, replace: true, resetScroll: false });

  return { filters, setFilters, resetFilters };
}
