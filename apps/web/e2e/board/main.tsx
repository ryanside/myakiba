import "@fontsource-variable/inter/opsz.css";
import "./board.css";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { createQueryClient } from "@/data/client";
import { routerOptions } from "@/router-options";
import { Route as dashboardRoute } from "@/routes/(app)/dashboard";
import { serveBoard } from "./backend";

serveBoard();

const root = createRootRoute({ component: Outlet });
const app = createRoute({
  getParentRoute: () => root,
  id: "(app)",
  component: () => (
    <main className="min-h-svh overflow-x-clip px-4 pt-4 pb-12 md:px-8">
      <Outlet />
    </main>
  ),
  beforeLoad: () => ({
    session: {
      user: {
        username: "hatsune_miku_collector_since_2007",
        currency: "USD",
        dateFormat: "MM/DD/YYYY",
      },
    },
  }),
});
function placeInApp<TRoute extends AnyRoute>(route: TRoute, path: string): TRoute {
  Object.assign(route.options, { id: path, path, getParentRoute: () => app });
  return route;
}

const queryClient = createQueryClient();
const router = createRouter({
  ...routerOptions,
  routeTree: root.addChildren([app.addChildren([placeInApp(dashboardRoute, "/dashboard")])]),
  context: { queryClient },
});

const container = document.querySelector("#app");
if (!container) throw new Error("The harness has no #app");
ReactDOM.createRoot(container).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
