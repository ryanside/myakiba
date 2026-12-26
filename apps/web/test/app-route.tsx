import { afterEach } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react/pure";
import type { RenderResult } from "@testing-library/react/pure";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute, AnyValidator, RouteComponent } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { signedInSession } from "./session";

const realFetch = globalThis.fetch;
const queryClients: QueryClient[] = [];

afterEach(() => {
  globalThis.fetch = realFetch;
  for (const client of queryClients.splice(0)) client.clear();
});

/** Answers every request the app sends until the test ends. Shop and tag fields find no saved terms. */
export function stubFetch(respond: (request: Request) => Response | Promise<Response>): void {
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Request(input, init);
      if (new URL(request.url).pathname === "/api/vocabulary")
        return Response.json({
          shops: [],
          unassignedShop: { ownedUses: 0, orderUses: 0 },
          tags: [],
          scales: [],
        });
      return respond(request);
    },
    { preconnect: realFetch.preconnect },
  );
}

export type AppPage = {
  readonly path: `/${string}`;
  readonly component: RouteComponent;
  readonly validateSearch: AnyValidator;
  readonly remountDeps?: AnyRoute["options"]["remountDeps"];
};

/** Renders `url` among `pages` inside the signed-in `(app)` layout. `goTo` moves that screen to another URL, and `currentUrl` says where it is. */
export async function renderAppRoute(
  url: string,
  pages: readonly AppPage[],
  queryClient: QueryClient,
  user: NonNullable<Parameters<typeof signedInSession>[0]>["user"] = {},
): Promise<
  RenderResult & { readonly goTo: (url: string) => void; readonly currentUrl: () => string }
> {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: signedInSession({ user }) }),
  });
  const history = createMemoryHistory({ initialEntries: [url] });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren(pages.map((page) => createRoute({ getParentRoute: () => app, ...page }))),
    ]),
    history,
  });
  await router.load();
  const rendered = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return {
    ...rendered,
    goTo: (next) => history.push(next),
    currentUrl: () => history.location.href,
  };
}

/** Renders `url` among real file routes, given as [route, id, path], under a signed-in `(app)` route, as the generated route tree places them. Each of `standIns` is a path that shows only a heading. */
export async function openFileRoutes(
  url: string,
  fileRoutes: readonly (readonly [route: AnyRoute, id: string, path: string])[],
  standIns: readonly string[] = [],
) {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: signedInSession() }),
  });
  for (const [route, id, path] of fileRoutes) {
    Object.assign(route.options, { id, path, getParentRoute: () => app });
  }
  const pages: AnyRoute[] = [
    ...fileRoutes.map(([route]) => route),
    ...standIns.map((path) =>
      createRoute({ getParentRoute: () => app, path, component: () => <h1>Page {path}</h1> }),
    ),
  ];
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  queryClients.push(queryClient);
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren(pages)]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: { queryClient },
  });
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { queryClient, router };
}

/** Renders `ui` alone inside the `(app)` layout, for a reader whose currency is yen. */
export async function renderInApp(ui: ReactNode): Promise<void> {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: { user: { currency: "JPY", dateFormat: "MM/DD/YYYY" } } }),
  });
  const page = createRoute({ getParentRoute: () => app, path: "/", component: () => ui });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
}
