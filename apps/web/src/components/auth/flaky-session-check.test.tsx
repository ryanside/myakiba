import {
  cancelled,
  forgetCombinedSignals,
  forgetPromiseResolvers,
  nextRequests,
  seconds,
} from "../../../test/flaky-network";
import type { Fate } from "../../../test/flaky-network";
import { afterEach, expect, mock, test } from "bun:test";
import { act, cleanup, render } from "@testing-library/react";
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
import { createSessionSource } from "@/lib/session";
import { signedInSession } from "../../../test/session";

await mock.module("@/lib/page-background", () => ({
  downloadPageBackground: () => {},
  preparePageBackground: () => {},
  getPageBackground: () => {},
}));

const { Route: appRoute } = await import("@/routes/(app)/route");
const { authClient } = await import("@/lib/auth-client");
const { SessionWatch } = await import("./session-watch");

const sessionStore = authClient.$store.atoms.session;
const unchecked = sessionStore?.get();
const realOnLine = Object.getOwnPropertyDescriptor(navigator, "onLine");
const setOnline = (onLine: boolean) => {
  Object.defineProperty(navigator, "onLine", { value: onLine, configurable: true });
  window.dispatchEvent(new Event(onLine ? "online" : "offline"));
};

afterEach(async () => {
  cleanup();
  // The store forgets its last check a second after its last reader leaves, and a check left open ends too.
  await seconds(40);
  sessionStore?.set(unchecked);
  if (realOnLine) Object.defineProperty(navigator, "onLine", realOnLine);
  else Reflect.deleteProperty(navigator, "onLine");
});

/** Opens a signed-in page. Only its session check goes to the network. */
async function openPage(...fates: readonly [Fate, ...Fate[]]) {
  const requests = nextRequests(...fates);
  const sessions = createSessionSource();
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    beforeLoad: appRoute.options.beforeLoad,
    errorComponent: appRoute.options.errorComponent,
    component: Outlet,
  });
  const dashboard = createRoute({
    getParentRoute: () => app,
    path: "/dashboard",
    component: () => <h1>Dashboard</h1>,
  });
  const queryClient = new QueryClient();
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([dashboard])]),
    history: createMemoryHistory({ initialEntries: ["/dashboard"] }),
    context: { queryClient, readSession: sessions.read },
    defaultPendingMinMs: 0,
  });
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
        <SessionWatch router={router} sessions={sessions} />
      </QueryClientProvider>,
    );
  });
  await seconds(0.2);
  expect(requests).toEqual(["GET /api/auth/get-session"]);
  expect(shown()).toBe("");
  return requests;
}

const shown = () => document.body.textContent;
const signedIn = () => Response.json(signedInSession());

test("a session check that never answers does not leave the page blank", async () => {
  const requests = await openPage("silent", signedIn());
  await seconds(11);
  expect(shown()).toBe("Dashboard");
  expect(requests).toHaveLength(2);
});

test.each([12, 20, 28])(
  "a session check the server needs %i seconds for opens the page then",
  async (starts) => {
    const requests = await openPage({ starts, gives: signedIn() });
    await seconds(starts - 0.8);
    expect(shown()).toBe("");
    await seconds(0.8);
    expect(shown()).toBe("Dashboard");
    expect(requests).toHaveLength(2);
  },
);

test("a session check opens the page in a Safari without Promise.withResolvers", async () => {
  using _safari = forgetPromiseResolvers();
  await openPage({ starts: 12, gives: signedIn() });
  await seconds(12);
  expect(shown()).toBe("Dashboard");
});

test("a session check cancelled while both its asks are open ends both", async () => {
  const requests = nextRequests("silent");
  const leaving = new AbortController();
  const check = authClient.getSession({ fetchOptions: { signal: leaving.signal } }).catch(() => {});
  await seconds(12);
  expect(cancelled()).toEqual([false, false]);
  leaving.abort();
  await check;
  expect(cancelled()).toEqual([true, true]);
  await seconds(60);
  expect(requests).toHaveLength(2);
});

test.each(["cut", "lost"] as const)(
  "a page whose session check is %s once opens a second later",
  async (fate) => {
    const requests = await openPage(fate, signedIn());
    await seconds(1);
    expect(shown()).toBe("Dashboard");
    expect(requests).toHaveLength(2);
  },
);

test("a session check that is lost for good offers to try again within 3 seconds, after 2 more asks", async () => {
  const requests = await openPage("lost");
  await seconds(3);
  expect(shown()).toContain("Couldn't check your session");
  await seconds(60);
  expect(requests).toHaveLength(3);
});

test("a session check no ask of which is answered offers to try again after about 30 seconds", async () => {
  const requests = await openPage("silent");
  await seconds(29);
  expect(shown()).toBe("");
  await seconds(3);
  expect(shown()).toContain("Couldn't check your session");
  expect(requests).toHaveLength(2);
});

test("a session check lost while the browser is offline is sent again once it is back online", async () => {
  const requests = await openPage("lost", signedIn());
  setOnline(false);
  await seconds(15);
  expect(requests).toHaveLength(1);
  setOnline(true);
  await seconds(1);
  expect(shown()).toBe("Dashboard");
});

test("a session check whose answer stops part way offers to try again after 30 seconds, in WebKit too", async () => {
  using _webkit = forgetCombinedSignals();
  await openPage("stopped");
  await seconds(31);
  expect(shown()).toContain("Couldn't check your session");
});
