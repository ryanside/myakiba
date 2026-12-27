import { afterEach, expect, mock, test } from "bun:test";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryHistory,
  createRootRouteWithContext,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import { QueryClient } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Toaster } from "@/components/ui/toast";
import type { RouterAppContext } from "@/routes/__root";
import { PassingTurnstile } from "../../../test/turnstile";
import { answerFetch } from "../../../test/fetch";
import { signedInSession } from "../../../test/session";

await mock.module("@marsidev/react-turnstile", () => ({ Turnstile: PassingTurnstile }));

const consentURL = "https://accounts.google.com/o/oauth2/auth?client_id=myakiba";
const dashboardURL = "http://localhost:3001/dashboard";
const initialURL = window.location.href;
const consent = () => Response.json({ url: consentURL, redirect: true });
let respond = consent;
const requests: { url: string; body: unknown }[] = [];
answerFetch(async (request) => {
  requests.push({ url: request.url, body: await request.json() });
  return respond();
});
const { default: SignInForm } = await import("./sign-in-form");
const { default: SignUpForm } = await import("./sign-up-form");
const { Route: loginRoute } = await import("@/routes/(auth)/login");
const { Route: signupRoute } = await import("@/routes/(auth)/signup");

const navigations: string[] = [];
const record = (url: string | URL) => navigations.push(String(url));
const hrefOf = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(window.location), "href");

function recordNavigations() {
  Object.defineProperties(window.location, {
    href: { configurable: true, get: () => hrefOf?.get?.call(window.location), set: record },
    assign: { configurable: true, value: record },
    replace: { configurable: true, value: record },
  });
}

function stopRecordingNavigations() {
  for (const key of ["href", "assign", "replace"]) {
    Reflect.deleteProperty(window.location, key);
  }
  navigations.length = 0;
}

afterEach(() => {
  stopRecordingNavigations();
  respond = consent;
  requests.length = 0;
  window.location.href = initialURL;
});

const signInForm = () => <SignInForm redirectTo="/dashboard" />;
const signUpForm = () => <SignUpForm />;

async function renderForm(path: string, form: () => ReactNode) {
  window.location.href = `http://localhost:3001${path}`;
  recordNavigations();
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  const page = createRoute({ getParentRoute: () => root, path, component: form });
  const dashboard = createRoute({
    getParentRoute: () => root,
    path: "/dashboard",
    component: () => <h1>Dashboard</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([page, dashboard]),
    history: createMemoryHistory({ initialEntries: [path] }),
    context: {
      queryClient: new QueryClient(),
      readSession: async () => ({ session: null, unavailable: false }),
    },
    defaultPendingMinMs: 0,
  });
  render(
    <Toaster>
      <RouterProvider router={router} />
    </Toaster>,
  );
  const button = await screen.findByRole("button", { name: "Continue with Google" });
  return { router, button };
}

test.each([
  ["sign-in", "/login", signInForm],
  ["signup", "/signup", signUpForm],
] as const)(
  "Google %s opens consent without navigating through the signed-out app",
  async (_name, path, form) => {
    const { router, button } = await renderForm(path, form);
    fireEvent.click(button);
    await waitFor(() => expect(navigations).toContain(consentURL));
    expect(navigations).toEqual([consentURL]);
    expect(router.state.location.pathname).toBe(path);
    expect(requests).toHaveLength(1);
    expect(requests[0]?.url).toEndWith("/sign-in/social");
    expect(requests[0]?.body).toMatchObject({
      provider: "google",
      callbackURL: dashboardURL,
      errorCallbackURL: `http://localhost:3001${path}`,
    });
  },
);

test("a failed Google sign-in shows the server's error and stays on login", async () => {
  respond = () => Response.json({ message: "Google sign-in is unavailable" }, { status: 503 });
  const { router, button } = await renderForm("/login", signInForm);
  fireEvent.click(button);
  expect(await screen.findByText("Google sign-in is unavailable")).toBeDefined();
  expect(navigations).toEqual([]);
  expect(router.state.location.pathname).toBe("/login");
});

test.each([
  ["/login", "access_denied", loginRoute, "Google sign-in wasn't finished"],
  ["/signup", "access_denied", signupRoute, "Google sign-in wasn't finished"],
  ["/login", "state_mismatch", loginRoute, "Couldn't sign in with Google"],
  ["/signup", "account_not_linked", signupRoute, "Couldn't sign up with Google"],
] as const)(
  "%s says so when Google sends the person back with %s",
  async (path, code, route, notice) => {
    const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
    Object.assign(route.options, { id: path, path, getParentRoute: () => root });
    const router = createRouter({
      routeTree: root.addChildren([route as AnyRoute]),
      history: createMemoryHistory({
        initialEntries: [
          `${path}?redirect=%2Forders&forgotten=true&error=${code}&error_description=The+user+denied+access`,
        ],
      }),
      context: {
        queryClient: new QueryClient(),
        readSession: async () => ({ session: null, unavailable: false }),
      },
    });
    render(
      <Toaster>
        <RouterProvider router={router} />
      </Toaster>,
    );
    expect(await screen.findByText(notice)).toBeDefined();
    await waitFor(() => expect(router.state.location.search).toEqual({ redirect: "/orders" }));
    expect(router.history.length).toBe(1);
  },
);

test.each([
  ["/login?forgotten=true&error=state_mismatch", "/settings?section=account&error=state_mismatch"],
  ["/login?redirect=%2Forders&error=access_denied", "/orders"],
])("a signed-in person whose Google error comes back to %s goes to %s", async (from, to) => {
  const root = createRootRouteWithContext<RouterAppContext>()({ component: Outlet });
  Object.assign(loginRoute.options, { id: "/login", path: "/login", getParentRoute: () => root });
  const page = (path: string) => createRoute({ getParentRoute: () => root, path });
  const router = createRouter({
    routeTree: root.addChildren([loginRoute as AnyRoute, page("/settings"), page("/orders")]),
    history: createMemoryHistory({ initialEntries: [from] }),
    context: {
      queryClient: new QueryClient(),
      readSession: async () => ({ session: signedInSession(), unavailable: false }),
    },
  });
  await router.load();
  expect(router.state.location.href).toBe(to);
});
