import { afterEach, expect, mock, test } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RouterAppContext } from "@/routes/__root";
import { stubFetch } from "../../test/app-route";
import { answerAuth, resetAuthAnswers } from "../../test/better-auth";
import { ANSWERS } from "../../test/page-answers";
import { signedInSession } from "../../test/session";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));

const { Route: appRoute } = await import("@/routes/(app)/route");
const { Route: analyticsRoute } = await import("@/routes/(app)/analytics");
const { Route: sectionRoute } = await import("@/routes/(app)/analytics_.$sectionName");
const { Route: calendarRoute } = await import("@/routes/(app)/calendar");
const { Route: collectionRoute } = await import("@/routes/(app)/collection");
const { Route: dashboardRoute } = await import("@/routes/(app)/dashboard");
const { Route: expensesRoute } = await import("@/routes/(app)/expenses");
const { Route: ordersRoute } = await import("@/routes/(app)/orders");
const { Route: orderRoute } = await import("@/routes/(app)/orders_.$id");

const pages: readonly (readonly [path: string, route: AnyRoute])[] = [
  ["/analytics", analyticsRoute],
  ["/analytics_/$sectionName", sectionRoute],
  ["/calendar", calendarRoute],
  ["/collection", collectionRoute],
  ["/dashboard", dashboardRoute],
  ["/expenses", expensesRoute],
  ["/orders", ordersRoute],
  ["/orders_/$id", orderRoute],
];

let queryClient = new QueryClient();
afterEach(() => {
  queryClient.clear();
  resetAuthAnswers();
});

const down = () => new Response("Internal failure", { status: 500 });

/** Opens `url` in the real app layout. `answerWith` replaces the server's answers from then on. */
async function open(url: string) {
  let answer = (request: Request): Response => {
    const found = ANSWERS.get(new URL(request.url).pathname);
    return found ? Response.json(found) : down();
  };
  answerAuth(() => Response.json(signedInSession()));
  stubFetch((request) => answer(request));
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: appRoute.options.beforeLoad,
    component: appRoute.options.component,
  });
  const router = createRouter({
    routeTree: root.addChildren([
      app.addChildren(
        pages.map(([path, { options }]) =>
          createRoute({
            getParentRoute: () => app,
            path,
            component: options.component,
            validateSearch: options.validateSearch,
          }),
        ),
      ),
    ]),
    history: createMemoryHistory({ initialEntries: [url] }),
    context: {
      queryClient,
      readSession: async () => ({ session: signedInSession(), unavailable: false }),
    },
    defaultPendingMinMs: 0,
  });
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByRole("heading", { level: 1 });
  await settled();
  const working = answer;
  return {
    answerWith: (next: typeof answer) => {
      answer = next;
    },
    working,
  };
}

const settled = () => waitFor(() => expect(queryClient.isFetching()).toBe(0));

/** Reads everything on screen again, as the next write, or a return to the tab, does. */
const readAgain = () =>
  act(() => {
    void queryClient.invalidateQueries();
  });

const sign = () => screen.queryByText("Figures may be out of date");
const shownSign = () => screen.findByText("Figures may be out of date");
const tryAgain = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Try again" }));

test.each([
  ["The Dashboard's Overview", "/dashboard"],
  ["The Dashboard's Monthly", "/dashboard?tab=monthly"],
  ["Orders", "/orders"],
  ["An Order", "/orders_/od-1"],
  ["Collection", "/collection"],
  ["Expenses", "/expenses"],
  ["Analytics", "/analytics"],
  ["An Analytics section", "/analytics_/shops"],
  ["The Calendar", "/calendar"],
])("%s says that its figures may be out of date until a later read works", async (_page, url) => {
  const server = await open(url);
  expect(sign()).toBeNull();

  server.answerWith(down);
  await readAgain();
  const shown = await shownSign();
  expect(shown.getAttribute("role")).toBe("status");
  expect(screen.queryAllByText(/Failed to load/u)).toHaveLength(0);

  server.answerWith(server.working);
  await tryAgain();
  await waitFor(() => expect(sign()).toBeNull());
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});

test("the sign stays when Try again fails, and goes when the page's own next read works", async () => {
  const server = await open("/dashboard");
  server.answerWith(down);
  await readAgain();
  await shownSign();
  await tryAgain();
  await settled();
  expect(sign()).not.toBeNull();

  server.answerWith(server.working);
  await readAgain();
  await waitFor(() => expect(sign()).toBeNull());
});

test("an Order that is gone shows no sign, since its figures are not old", async () => {
  const server = await open("/orders_/od-1");
  server.answerWith((request) =>
    new URL(request.url).pathname.startsWith("/api/orders/od-1")
      ? Response.json("Order not found", { status: 404 })
      : server.working(request),
  );
  await readAgain();
  await settled();
  const read = queryClient.getQueryState(["order", "od-1"]);
  expect(read).toMatchObject({ status: "error", data: { orderId: "od-1" } });
  expect(sign()).toBeNull();
});
