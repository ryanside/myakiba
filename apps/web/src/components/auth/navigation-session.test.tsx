import { afterAll, afterEach, expect, test } from "bun:test";
import { act, cleanup, render, screen } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import type { RouterAppContext } from "@/routes/__root";
import { signedInSession } from "../../../test/session";

let sessionRequests = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = Object.assign(
  async () => {
    sessionRequests++;
    return Response.json(signedInSession());
  },
  { preconnect: realFetch.preconnect },
);
const { Route: loginRoute } = await import("@/routes/(auth)/login");
const { Route: signupRoute } = await import("@/routes/(auth)/signup");

afterEach(() => {
  cleanup();
  sessionRequests = 0;
});
afterAll(() => {
  globalThis.fetch = realFetch;
});

function makeRouter(path: string) {
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const login = createRoute({
    getParentRoute: () => root,
    path: "/login",
    validateSearch: loginRoute.options.validateSearch,
    beforeLoad: loginRoute.options.beforeLoad,
    component: () => <h1>Login</h1>,
  });
  const signup = createRoute({
    getParentRoute: () => root,
    path: "/signup",
    beforeLoad: signupRoute.options.beforeLoad,
    component: () => <h1>Sign up</h1>,
  });
  return createRouter({
    routeTree: root.addChildren([login, signup]),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: {
      queryClient: new QueryClient(),
      readSession: async () => ({ session: null, unavailable: false }),
    },
    defaultPendingMinMs: 0,
  });
}

test("the auth pages read the same session as the app instead of checking it again", async () => {
  const router = makeRouter("/login");
  render(<RouterProvider router={router} />);
  await screen.findByRole("heading", { name: "Login" });
  await act(() => router.navigate({ to: "/signup" }));
  expect(await screen.findByRole("heading", { name: "Sign up" })).toBeTruthy();
  expect(router.state.location.pathname).toBe("/signup");
  expect(sessionRequests).toBe(0);
});
