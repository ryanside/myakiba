import { afterEach } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react/pure";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { Route as calendarRoute } from "@/routes/(app)/calendar";
import type { CalendarMoney, CalendarResponse, WishlistRelease } from "@/queries/calendar";
import { stubFetch } from "./app-route";
import { signedInSession } from "./session";

export type CalendarAnswer = CalendarResponse | CalendarMoney | readonly WishlistRelease[] | null;

const queryClients: QueryClient[] = [];
afterEach(() => {
  for (const client of queryClients.splice(0)) client.clear();
});

/** Opens the Calendar through its own route, loader included. `respond` answers each API request. */
export async function openCalendarPage(
  search: string,
  respond: (url: URL, method: string) => CalendarAnswer,
) {
  const requests: URL[] = [];
  stubFetch((request) => {
    const url = new URL(request.url);
    requests.push(url);
    return Response.json(respond(url, request.method));
  });
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: signedInSession() }),
  });
  Object.assign(calendarRoute.options, {
    id: "/calendar",
    path: "/calendar",
    getParentRoute: () => app,
  });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClients.push(queryClient);
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([calendarRoute])]),
    history: createMemoryHistory({ initialEntries: [`/calendar${search}`] }),
    context: { queryClient },
  });
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { queryClient, requests, router };
}
