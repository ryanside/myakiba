import { inOlderSafari, nextRequests, seconds } from "../../../test/flaky-network";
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
  return requests;
}

const shown = () => document.body.textContent;
const signedIn = () => Response.json(signedInSession());
const refusal = (status: number) => new Response(null, { status });

test.each(["cut", "lost"] as const)(
  "a page whose session check is %s once opens a second later",
  async (fate) => {
    const requests = await openPage(fate, signedIn());
    expect(shown()).toBe("");
    await seconds(1);
    expect(shown()).toBe("Dashboard");
    expect(requests).toHaveLength(2);
  },
);

test("a page whose session check gets a proxy's 502 once opens a second later", async () => {
  await openPage(refusal(502), signedIn());
  await seconds(1);
  expect(shown()).toBe("Dashboard");
});

test.each([12, 20, 28])(
  "a session check the server needs %i seconds for opens the page then, after one request",
  async (starts) => {
    const requests = await openPage({ starts, gives: signedIn() });
    await seconds(starts - 0.8);
    expect(shown()).toBe("");
    await seconds(0.8);
    expect(shown()).toBe("Dashboard");
    expect(requests).toHaveLength(1);
  },
);

test.each<[string, Fate, number]>([
  ["is lost", "lost", 3],
  ["is cut", "cut", 3],
  ["gets a proxy's 502", refusal(502), 3],
  ["gets a 500", refusal(500), 1],
  ["gets a 429", refusal(429), 1],
])(
  "a session check that %s every time offers to try again within 3 seconds",
  async (_name, fate, count) => {
    const requests = await openPage(fate);
    await seconds(3);
    expect(shown()).toContain("Couldn't check your session");
    await seconds(60);
    expect(requests).toHaveLength(count);
  },
);

test.each(["silent", "stopped"] as const)(
  "a session check whose answer is %s offers to try again after 30 seconds and one request",
  async (fate) => {
    const requests = await openPage(fate);
    await seconds(29);
    expect(shown()).toBe("");
    await seconds(2);
    expect(shown()).toContain("Couldn't check your session");
    expect(requests).toHaveLength(1);
  },
);

test("a session check is asked again in an older Safari too", async () => {
  using _safari = inOlderSafari();
  await openPage("lost", signedIn());
  await seconds(1);
  expect(shown()).toBe("Dashboard");
});

test("a session check that its caller cancels ends, and is not asked again", async () => {
  const requests = nextRequests("silent");
  const leaving = new AbortController();
  let ended = false;
  void authClient.getSession({ fetchOptions: { signal: leaving.signal } }).catch(() => {
    ended = true;
  });
  await seconds(5);
  expect(ended).toBe(false);
  leaving.abort();
  await seconds(5);
  expect(ended).toBe(true);
  expect(requests).toHaveLength(1);
});

test.each([2, 10])(
  "a session check whose 504 takes %i seconds to arrive offers to try again then, after one request",
  async (starts) => {
    const requests = await openPage({ starts, gives: refusal(504) });
    await seconds(starts - 1);
    expect(shown()).toBe("");
    await seconds(1);
    expect(shown()).toContain("Couldn't check your session");
    await seconds(60);
    expect(requests).toHaveLength(1);
  },
);

test("a session check lost just before the browser goes offline says so within a second, and the page opens once it is back online", async () => {
  const requests = await openPage("lost", signedIn());
  setOnline(false);
  await seconds(1);
  expect(shown()).toContain("Couldn't check your session");
  await seconds(40);
  expect(requests).toHaveLength(1);
  setOnline(true);
  await seconds(1);
  expect(shown()).toBe("Dashboard");
  expect(requests).toHaveLength(2);
});

test("the session's error is not in a file of its own, which could not be downloaded offline", () => {
  expect(appRoute.options.codeSplitGroupings?.flat()).toEqual(["component"]);
});

test("a sign-in that is lost is sent once", async () => {
  const requests = nextRequests("lost");
  void authClient.signIn.email({ email: "a@example.com", password: "secret" }).catch(() => {});
  await seconds(10);
  expect(requests).toEqual(["POST /api/auth/sign-in/email"]);
});
