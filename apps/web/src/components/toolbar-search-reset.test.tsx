import { afterEach, beforeEach, describe, expect, jest, mock, spyOn, test } from "bun:test";
import { act, render, screen } from "@testing-library/react";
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
import { SEARCH_DEBOUNCE_MS } from "@/hooks/use-debounced-text";
import { OrdersToolbar } from "./orders/orders-toolbar";
import { toast } from "./ui/toast";
import { elapse, elapseDuring, stopFakeTime } from "../../test/fake-time";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  stopFakeTime();
  mock.restore();
});

const SESSION_CHECK_MS = SEARCH_DEBOUNCE_MS + 50;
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
    clearButton: () => screen.queryByRole("button", { name: "Clear search" }),
    clearSearch: () => screen.getByRole("button", { name: "Clear search" }),
    resetButton: () => screen.getByRole("button", { name: "Reset Filters" }),
    isResetOff: () =>
      screen.getByRole<HTMLButtonElement>("button", { name: "Reset Filters" }).disabled,
  };
}

describe.each(["/orders", "/collection"])("Clear search on %s", (path) => {
  test("is absent with no text and appears as text is typed, before the search commits", async () => {
    const { user, router, input, clearButton } = await renderToolbar(path);
    expect(clearButton()).toBeNull();

    await user.type(input(), "m");

    expect(router.state.location.search.search).toBeUndefined();
    expect(clearButton()).not.toBeNull();
  });

  test("clears a committed search at once, keeps the sort and puts the focus in the box", async () => {
    const { user, router, input, clearButton, clearSearch } = await renderToolbar(
      `${path}?search=mi&sort=shop&order=asc`,
    );
    expect(input().value).toBe("mi");

    await user.click(clearSearch());

    expect(new URLSearchParams(router.history.location.search).has("search")).toBe(false);
    await elapse(SETTLE_MS);
    expect({
      search: router.state.location.search,
      shown: input().value,
      clear: clearButton(),
      searchFocused: document.activeElement === input(),
    }).toEqual({
      search: { sort: "shop", order: "asc" },
      shown: "",
      clear: null,
      searchFocused: true,
    });
  });

  test("drops a first search typed just before it", async () => {
    const { user, router, input, clearSearch } = await renderToolbar(path);
    await user.type(input(), "mi");
    await user.click(clearSearch());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", searchFocused: true });
  });

  test("drops text typed after an outside change when it comes within the debounce", async () => {
    const { user, router, navigate, input, clearSearch } = await renderToolbar(
      `${path}?search=Ram`,
    );
    await user.click(input());
    await navigate({ to: ".", search: (prev) => ({ ...prev, search: "Rem" }) });
    await user.type(input(), "x");
    await user.click(clearSearch());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", searchFocused: true });
  });

  test("clears text an outside change already cleared from the URL and keeps the focus in the box", async () => {
    const { user, router, navigate, input, clearSearch } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBeUndefined();
    expect(input().value).toBe("mi");

    await user.click(clearSearch());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", searchFocused: true });
  });

  test("goes when an outside change clears a search typed and committed here", async () => {
    const { user, router, navigate, input, clearButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");
    act(() => input().blur());
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect({ shown: input().value, clear: clearButton() }).toEqual({ shown: "", clear: null });
  });

  test("stays while the focused box defers an outside clear, and goes when blur applies it", async () => {
    const { user, navigate, input, clearButton } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);
    expect(input().value).toBe("mi");
    expect(clearButton()).not.toBeNull();

    act(() => input().blur());

    expect({ shown: input().value, clear: clearButton() }).toEqual({ shown: "", clear: null });
  });
});

describe.each(["/orders", "/collection"])("Reset Filters on %s", (path) => {
  test("is off while nothing is filtered, sorted or typed", async () => {
    const { isResetOff } = await renderToolbar(path);
    expect(isResetOff()).toBe(true);
  });

  test("stays off for a flag that is off", async () => {
    const { isResetOff } = await renderToolbar(`${path}?overdue=false&undated=false`);
    expect(isResetOff()).toBe(true);
  });

  test("turns on as soon as text is typed before the search commits", async () => {
    const { user, router, input, isResetOff } = await renderToolbar(path);
    await user.type(input(), "mi");

    expect(router.state.location.search.search).toBeUndefined();
    expect(isResetOff()).toBe(false);
  });

  test("turns off when an outside change clears a search typed and committed here", async () => {
    const { user, router, navigate, input, isResetOff } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");
    await user.tab();
    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      resetOff: isResetOff(),
    }).toEqual({ search: undefined, shown: "", resetOff: true });
  });

  test("keeps Reset while an outside clear is deferred by the focused search", async () => {
    const { user, router, navigate, input, isResetOff } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    expect(router.state.location.search.search).toBe("mi");

    await navigate({ to: path, search: {} });
    await elapse(SETTLE_MS);

    expect(input().value).toBe("mi");
    expect(isResetOff()).toBe(false);
  });

  test("clears a deferred search and the sort when Reset is clicked", async () => {
    const { user, router, navigate, input, isResetOff, resetButton } = await renderToolbar(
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
      resetOff: isResetOff(),
      searchFocused: document.activeElement === input(),
    }).toEqual({
      search: undefined,
      order: undefined,
      shown: "",
      resetOff: true,
      searchFocused: true,
    });
  });

  test("clears a deferred search and restores focus when Reset is on only for its text", async () => {
    const { user, router, navigate, input, resetButton, isResetOff } = await renderToolbar(path);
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
      resetOff: isResetOff(),
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", resetOff: true, searchFocused: true });
  });

  test("turns Reset off when blur applies a deferred outside clear", async () => {
    const { user, navigate, input, isResetOff } = await renderToolbar(path);
    await user.type(input(), "mi");
    await elapse(SETTLE_MS);
    await navigate({ to: path, search: {} });
    expect(isResetOff()).toBe(false);

    await user.tab();

    expect(input().value).toBe("");
    expect(isResetOff()).toBe(true);
  });

  test("drops text typed after an outside change when Reset comes within the debounce", async () => {
    const { user, router, navigate, input, resetButton, isResetOff } = await renderToolbar(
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
      resetOff: isResetOff(),
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", resetOff: true, searchFocused: true });
  });

  test("drops a first search typed just before Reset, though Reset leaves the search unchanged", async () => {
    const { user, router, input, resetButton, isResetOff } = await renderToolbar(path);
    await user.type(input(), "mi");
    await user.click(resetButton());
    await elapse(SETTLE_MS);

    expect({
      search: router.state.location.search.search,
      shown: input().value,
      resetOff: isResetOff(),
      searchFocused: document.activeElement === input(),
    }).toEqual({ search: undefined, shown: "", resetOff: true, searchFocused: true });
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
      toasts: [{ type: "error", title: "Couldn't reset filters" }],
      searchFocused: true,
    });
  });
});

test("Collection sorted by its Release column names that column in the Sort menu", async () => {
  await renderToolbar("/collection?sort=releaseDate&order=asc");
  expect(screen.getByRole("combobox", { name: "Sorted by Release, ascending" })).toBeTruthy();
});
