import { afterEach, beforeEach, describe, expect, jest, test } from "bun:test";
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
import { elapse, elapseDuring, stopFakeTime } from "../../test/fake-time";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  stopFakeTime();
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

test("Collection sorted by its Release column names that column in the Sort menu", async () => {
  await renderToolbar("/collection?sort=releaseDate&order=asc");
  expect(screen.getByRole("combobox", { name: "Sorted by Release, ascending" })).toBeTruthy();
});
