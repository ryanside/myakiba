import { afterEach, beforeEach, expect, mock, spyOn, test } from "bun:test";
import { act, fireEvent, render, screen } from "@testing-library/react";
import {
  createBrowserHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { AnyRouter } from "@tanstack/react-router";
import { addPagesLate } from "./late-pages";

beforeEach(() => {
  window.happyDOM.setURL("http://localhost:3000/");
});
afterEach(() => {
  mock.restore();
});

async function openHomepage() {
  const root = createRootRoute({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => (
      <>
        <h1>Home</h1>
        <Link to="/login" preload="intent" preloadDelay={0}>
          Sign in
        </Link>
      </>
    ),
  });
  const loadLogin = mock(() => {});
  const login = createRoute({
    getParentRoute: () => root,
    path: "/login",
    loader: loadLogin,
    component: () => <h1>Login</h1>,
  });
  const router: AnyRouter = createRouter({
    routeTree: root.addChildren([home]),
    history: createBrowserHistory(),
    defaultPendingMinMs: 0,
  });
  let files = Promise.withResolvers<null>();
  const load = mock(async () => {
    await files.promise;
    root.addChildren([home, login]);
    router.setRoutes(router.buildRouteTree());
  });
  const loadPages = addPagesLate(router, load);
  render(<RouterProvider router={router} />);
  const link = await screen.findByRole("link", { name: "Sign in" });
  return {
    link,
    load,
    loadPages,
    loadLogin,
    arrive: () => act(async () => files.resolve(null)),
    fail: () =>
      act(async () => {
        files.reject(new TypeError("Failed to fetch dynamically imported module"));
        files = Promise.withResolvers<null>();
      }),
  };
}

test("a click before the pages are there keeps the homepage, then opens the page", async () => {
  const { link, load, arrive } = await openHomepage();
  await act(async () => fireEvent.click(link));
  expect(load).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("heading").textContent).toBe("Home");
  await arrive();
  expect(await screen.findByRole("heading", { name: "Login" })).toBeTruthy();
  expect(window.location.pathname).toBe("/login");
});

test("two clicks on one link while the pages load make one step in the history", async () => {
  const { link, arrive } = await openHomepage();
  const before = window.history.length;
  await act(async () => fireEvent.click(link));
  await act(async () => fireEvent.click(link));
  await arrive();
  await screen.findByRole("heading", { name: "Login" });
  expect(window.history.length).toBe(before + 1);
});

test("a hover loads the pages and what the page under it reads", async () => {
  const { link, load, loadLogin, arrive } = await openHomepage();
  await act(async () => {
    fireEvent.mouseEnter(link);
    fireEvent.mouseOver(link);
    await Bun.sleep(5);
  });
  expect(load).toHaveBeenCalledTimes(1);
  await arrive();
  await act(() => Bun.sleep(5));
  expect(loadLogin).toHaveBeenCalledTimes(1);
  expect(screen.getByRole("heading").textContent).toBe("Home");
});

test("pages that fail to load leave the click to the browser", async () => {
  spyOn(console, "error").mockImplementation(() => {});
  const assign = spyOn(window.location, "assign").mockImplementation(() => {});
  const { link, fail } = await openHomepage();
  await act(async () => fireEvent.click(link));
  await fail();
  expect(assign).toHaveBeenCalledWith("/login");
});

test("pages that failed to load are asked for again", async () => {
  const { load, loadPages, fail, arrive } = await openHomepage();
  const first = Promise.allSettled([loadPages()]);
  await fail();
  expect(await first).toMatchObject([{ status: "rejected" }]);
  const second = loadPages();
  await arrive();
  await second;
  expect(load).toHaveBeenCalledTimes(2);
});

test.each([
  [true, 1],
  [false, 0],
])("a first render with `_scroll.next` %s scrolls to the top %i times", async (next, times) => {
  const scrollTo = spyOn(window, "scrollTo").mockImplementation(() => {});
  const root = createRootRoute({ component: Outlet });
  const home = createRoute({
    getParentRoute: () => root,
    path: "/",
    component: () => <h1>Home</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([home]),
    history: createBrowserHistory(),
    scrollRestoration: true,
  });
  const rendered = Promise.withResolvers<null>();
  router.subscribe("onRendered", () => rendered.resolve(null));
  await router.load();
  router._scroll.next = next;
  render(<RouterProvider router={router} />);
  await act(() => rendered.promise);
  expect(scrollTo).toHaveBeenCalledTimes(times);
});
