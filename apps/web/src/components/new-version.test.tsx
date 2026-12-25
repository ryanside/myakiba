import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { RouterAppContext } from "@/routes/__root";
import { stubFetch } from "../../test/app-route";
import { signedInSession } from "../../test/session";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));
// The entries are MDX files that only Vite can list.
await mock.module("@/lib/changelog", () => ({ changelogEntries: [], formatChangelogDate: String }));

const { Route: appRoute } = await import("@/routes/(app)/route");
const { About } = await import("@/components/settings/about");
const { toast, Toaster } = await import("@/components/ui/toast");

const OLD = "1111111111111111111111111111111111111111";
const NEW = "2222222222222222222222222222222222222222";
const NOTICE = "A new version is available";

afterEach(() => {
  act(() => toast.close());
  cleanup();
  document.querySelector('meta[name="build-id"]')?.remove();
});

/** Opens Settings' About in the signed-in app, in a tab whose HTML names `tab`, while the server runs `server`. */
async function openAbout({ tab, server }: { readonly tab?: string; readonly server: string }) {
  if (tab !== undefined) {
    const meta = document.createElement("meta");
    meta.name = "build-id";
    meta.content = tab;
    document.head.append(meta);
  }
  stubFetch((request) =>
    Response.json(
      new URL(request.url).pathname === "/api/version"
        ? { buildId: server }
        : { items: [], totalCount: 0 },
    ),
  );
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: appRoute.options.beforeLoad,
    component: appRoute.options.component,
  });
  const about = createRoute({ getParentRoute: () => app, path: "/settings", component: About });
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([about])]),
    history: createMemoryHistory({ initialEntries: ["/settings"] }),
    context: {
      queryClient,
      readSession: async () => ({ session: signedInSession(), unavailable: false }),
    },
    defaultPendingMinMs: 0,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <Toaster />
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByText("Build");
  await act(() => Bun.sleep(50));
}

const commitLinks = () =>
  screen
    .queryAllByRole("link", { name: /opens the commit on GitHub/u })
    .map((link) => link.getAttribute("href")?.split("/").at(-1));

test("a tab opened before a deploy says that a new version is available", async () => {
  await openAbout({ tab: OLD, server: NEW });

  expect(screen.getByText(NOTICE)).toBeTruthy();
  expect(screen.getByText("Update available")).toBeTruthy();
  expect(commitLinks()).toEqual([OLD, NEW]);
});

test("a tab opened after a deploy shows its build and no notice", async () => {
  await openAbout({ tab: NEW, server: NEW });

  expect(screen.queryByText(NOTICE)).toBeNull();
  expect(screen.queryByText("Update available")).toBeNull();
  expect(commitLinks()).toEqual([NEW]);
});

test("a build with no id counts as dev, as the server's does", async () => {
  await openAbout({ server: "dev" });

  expect(screen.queryByText(NOTICE)).toBeNull();
  expect(screen.getByText("dev")).toBeTruthy();
});
