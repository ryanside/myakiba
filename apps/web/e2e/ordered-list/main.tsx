import "@fontsource-variable/inter/opsz.css";
import "./ordered-list.css";
import { QueryClientProvider } from "@tanstack/react-query";
import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import ReactDOM from "react-dom/client";
import { createQueryClient } from "@/data/client";
import { routerOptions } from "@/router-options";
import { Route as ordersRoute } from "@/routes/(app)/orders";
import { requests, serveOrders } from "./backend";

serveOrders();

const root = createRootRoute({ component: Outlet });
const app = createRoute({
  getParentRoute: () => root,
  id: "(app)",
  component: () => (
    <main className="min-h-svh overflow-x-clip px-4 py-10">
      <Outlet />
    </main>
  ),
  beforeLoad: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
});
function placeInApp<TRoute extends AnyRoute>(route: TRoute, path: string): TRoute {
  Object.assign(route.options, { id: path, path, getParentRoute: () => app });
  return route;
}
const orderPage = createRoute({
  getParentRoute: () => app,
  path: "/orders/$id",
  component: () => (
    <div className="flex flex-col gap-4">
      <h1>One Order</h1>
      <Link to="/orders">All Orders</Link>
    </div>
  ),
});

const queryClient = createQueryClient();
Object.assign(window, {
  requests,
  // A check can set the latency before the page loads.
  latency: window.latency ?? 25,
  forgetAnswers: () => queryClient.clear(),
});
const router = createRouter({
  ...routerOptions,
  routeTree: root.addChildren([app.addChildren([placeInApp(ordersRoute, "/orders"), orderPage])]),
  context: { queryClient },
});

const container = document.querySelector("#app");
if (!container) throw new Error("The harness has no #app");
ReactDOM.createRoot(container).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
