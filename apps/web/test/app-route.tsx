import { afterEach } from "bun:test";
import type { QueryClient } from "@tanstack/react-query";
import { QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react/pure";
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
import { signedInSession } from "./session";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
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
