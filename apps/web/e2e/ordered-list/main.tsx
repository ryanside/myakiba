import "@fontsource-variable/inter/opsz.css";
import "./ordered-list.css";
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
import { Toaster } from "@/components/ui/toast";
import { createQueryClient } from "@/data/client";
import { useUndoKeys } from "@/hooks/use-undo-keys";
import { routerOptions } from "@/router-options";
import { Route as collectionRoute } from "@/routes/(app)/collection";
import { Route as ordersRoute } from "@/routes/(app)/orders";
import { Route as orderRoute } from "@/routes/(app)/orders_.$id";
import { requests, serveLists } from "./backend";

serveLists();

function App() {
  useUndoKeys();
  return (
    <Toaster>
      <main className="min-h-svh overflow-x-clip px-4 py-10">
        <Outlet />
      </main>
    </Toaster>
  );
}

const root = createRootRoute({ component: Outlet });
const app = createRoute({
  getParentRoute: () => root,
  id: "(app)",
  component: App,
  beforeLoad: () => ({ session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } }),
});
function placeInApp<TRoute extends AnyRoute>(route: TRoute, path: string, id = path): TRoute {
  Object.assign(route.options, { id, path, getParentRoute: () => app });
  return route;
}
const itemPage = createRoute({
  getParentRoute: () => app,
  path: "/item/$externalId",
  component: () => <h1>One Item</h1>,
});

const queryClient = createQueryClient();
Object.assign(window, {
  requests,
  latency: window.latency ?? 25,
  forgetAnswers: () => queryClient.clear(),
});
const router = createRouter({
  ...routerOptions,
  routeTree: root.addChildren([
    app.addChildren([
      placeInApp(ordersRoute, "/orders"),
      placeInApp(orderRoute, "/orders/$id", "/orders_/$id"),
      placeInApp(collectionRoute, "/collection"),
      itemPage,
    ]),
  ]),
  context: { queryClient },
});

const container = document.querySelector("#app");
if (!container) throw new Error("The harness has no #app");
ReactDOM.createRoot(container).render(
  <QueryClientProvider client={queryClient}>
    <RouterProvider router={router} />
  </QueryClientProvider>,
);
