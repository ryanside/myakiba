import { afterEach, beforeEach, describe, expect, jest, mock, spyOn, test } from "bun:test";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { NavigateOptions } from "@tanstack/react-router";
import { collectionSearchSchema } from "@myakiba/contracts/collection/schema";
import { orderFiltersSchema } from "@myakiba/contracts/orders/schema";
import { CollectionToolbar } from "./collection/collection-toolbar";
import { OrdersToolbar } from "./orders/orders-toolbar";
import { toast } from "./ui/toast";
import { elapse, elapseDuring, stopFakeTime } from "../../test/fake-time";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  cleanup();
  stopFakeTime();
  mock.restore();
});

// The app route awaits a session check on every navigation, so a reset reaches the search box only after the 200 ms debounce.
const SESSION_CHECK_MS = 250;
const SETTLE_MS = 1000;

async function renderToolbar(url: string) {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, SESSION_CHECK_MS);
      });
      return { session: { user: { currency: "USD", dateFormat: "MM/DD/YYYY" } } };
    },
  });
  const orders = createRoute({
    getParentRoute: () => app,
    path: "/orders",
    component: OrdersToolbar,
    validateSearch: orderFiltersSchema,
  });
  const collection = createRoute({
    getParentRoute: () => app,
    path: "/collection",
    component: CollectionToolbar,
    validateSearch: collectionSearchSchema,
  });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([orders, collection])]),
    history: createMemoryHistory({ initialEntries: [url] }),
  });
  await elapseDuring(SESSION_CHECK_MS, () => router.load());
  render(
    <QueryClientProvider client={new QueryClient()}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  await screen.findByPlaceholderText("Search");

  return {
    user: userEvent.setup({ delay: null }),
    router,
    navigate: (options: NavigateOptions) =>
      elapseDuring(SESSION_CHECK_MS, () => router.navigate(options)),
    input: () => screen.getByPlaceholderText<HTMLInputElement>("Search"),
    resetButton: () => screen.getByRole("button", { name: "Reset Filters" }),
    queryResetButton: () => screen.queryByRole("button", { name: "Reset Filters" }),
  };
}

describe.each(["/orders", "/collection"])("Reset Filters on %s", (path) => {
  test("is hidden while nothing is filtered, sorted or typed", async () => {
    const { queryResetButton } = await renderToolbar(path);
    expect(queryResetButton()).toBeNull();
  });

  test("stays hidden for a flag that is off", async () => {
    const { queryResetButton } = await renderToolbar(`${path}?overdue=false&undated=false`);
    expect(queryResetButton()).toBeNull();
  });

  test("shows as soon as text is typed before the search commits", async () => {
    const { user, router, input, queryResetButton } = await renderToolbar(path);
    await user.type(input(), "mi");

    expect(router.state.location.search.search).toBeUndefined();
    expect(queryResetButton()).not.toBeNull();
  });

  test("hides when an outside change clears a search typed and committed here", async () => {
    const { user, router, navigate, input, queryResetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");
    await user.tab();
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      resetShown: queryResetButton() !== null,
    }).toEqual({ search: undefined, shown: "", resetShown: false });
  });

  test("keeps Reset while an outside clear is deferred by the focused search", async () => {
    const { user, router, navigate, input, queryResetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");

    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect(input().value).toBe("mi");
    expect(queryResetButton()).not.toBeNull();
  });

  test("clears a deferred search and the sort when Reset is clicked", async () => {
    const { user, router, navigate, input, queryResetButton, resetButton } = await renderToolbar(
      `${path}?order=asc`,
    );
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");

    await navigate({ to: path, search: { order: "asc" } });
    await elapse(SETTLE_MS);
    expect(input().value).toBe("mi");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      order: router.state.location.search.order,
      shown: input().value,
      resetShown: queryResetButton() !== null,
      searchFocused: document.activeElement === input(),
    }).toEqual({
      search: undefined,
      order: undefined,
      shown: "",
      resetShown: false,
      searchFocused: true,
    });
  });

  test("clears a deferred search and restores focus when Reset is shown only for its text", async () => {
    const { user, router, navigate, input, resetButton, queryResetButton } =
      await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect(router.state.location.search.search).toBeUndefined();
    expect(input().value).toBe("mi");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      resetShown: queryResetButton() !== null,
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", resetShown: false, searchFocused: true });
  });

  test("hides Reset when blur applies a deferred outside clear", async () => {
    const { user, navigate, input, queryResetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    await navigate({ to: path, search: {} });
    expect(queryResetButton()).not.toBeNull();

    await user.tab();

    expect(input().value).toBe("");
    expect(queryResetButton()).toBeNull();
  });

  test("hides Reset and restores search focus after resetting text typed after an outside change", async () => {
    const { user, navigate, input, resetButton, queryResetButton } = await renderToolbar(
      `${path}?search=Ram`,
    );
    await user.click(input());
    await navigate({ to: ".", search: (prev) => ({ ...prev, search: "Rem" }) });
    await user.type(input(), "x");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      resetShown: queryResetButton() !== null,
      searchFocused: document.activeElement === input(),
    }).toEqual({ resetShown: false, searchFocused: true });
  });

  test("hides Reset and restores search focus after resetting a first search within the debounce", async () => {
    const { user, input, resetButton, queryResetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      resetShown: queryResetButton() !== null,
      searchFocused: document.activeElement === input(),
    }).toEqual({ resetShown: false, searchFocused: true });
  });

  test("drops text typed after an outside change when Reset comes within the debounce", async () => {
    const { user, router, navigate, input, resetButton } = await renderToolbar(
      `${path}?search=Ram`,
    );
    await user.click(input());
    await navigate({ to: ".", search: (prev) => ({ ...prev, search: "Rem" }) });
    await user.type(input(), "x");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
    }).toEqual({ search: undefined, shown: "" });
  });

  test("drops a first search typed just before Reset, though Reset leaves the search unchanged", async () => {
    const { user, router, input, resetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
    }).toEqual({ search: undefined, shown: "" });
  });

  test("shows an error and returns focus to the search when Reset's navigation rejects", async () => {
    const { user, router, input, resetButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    const added = spyOn(toast, "add");
    spyOn(router, "navigate").mockRejectedValue(new Error("Navigation failed"));
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      toasts: added.mock.calls.map(([options]) => options),
      searchFocused: document.activeElement === input(),
    }).toEqual({
      toasts: [{ type: "error", title: "Failed to reset filters. Please try again." }],
      searchFocused: true,
    });
  });
});

test("Collection sorted by its Release column names that column in the Sort menu", async () => {
  await renderToolbar("/collection?sort=releaseDate&order=asc");
  expect(screen.getByRole("combobox", { name: "Sorted by Release, ascending" })).toBeTruthy();
});
