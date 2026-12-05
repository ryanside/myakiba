import { afterEach, expect, mock, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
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
import * as z from "zod";

const LISTS = [
  { listId: "list-themed", listTitle: "Themed displays" },
  { listId: "list-wishlist", listTitle: "Wishlist overflow" },
];

await mock.module("@/lib/treaty-client", () => ({
  app: {
    api: {
      search: {
        command: {
          get: async ({ query }: { readonly query: { readonly search: string } }) => ({
            data: {
              searchData: {
                collectionResults: [],
                orderResults: [],
                listResults: LISTS.filter(({ listTitle }) =>
                  listTitle.toLowerCase().includes(query.search.toLowerCase()),
                ),
              },
            },
            error: null,
          }),
        },
      },
    },
  },
}));

const { AppCommand } = await import("./app-command");

afterEach(cleanup);

function renderPalette() {
  const root = createRootRoute({
    component: () => (
      <>
        <AppCommand />
        <Outlet />
      </>
    ),
  });
  const page = (path: string) => createRoute({ getParentRoute: () => root, path });
  const settings = createRoute({
    getParentRoute: () => root,
    path: "/settings",
    validateSearch: z.object({ section: z.string().optional() }),
  });
  const router = createRouter({
    routeTree: root.addChildren([page("/"), settings, page("/lists/$listId")]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return router;
}

async function search(text: string) {
  const user = userEvent.setup();
  const router = renderPalette();
  await user.click(await screen.findByRole("button", { name: "Search" }));
  await user.type(await screen.findByRole("combobox"), text);
  return { user, router };
}

function groupHeadings(): (string | null)[] {
  return [...document.querySelectorAll("[cmdk-group-heading]")].map(
    (heading) => heading.textContent,
  );
}

test("typing a Settings row's name and pressing Enter opens Settings at that row", async () => {
  const { user, router } = await search("currency");
  const row = await screen.findByRole("option", { name: /^Currency/u });
  expect(row.textContent).toBe("CurrencyPreferences");

  await user.keyboard("{Enter}");

  await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  expect(router.state.location.search).toEqual({ section: "preferences" });
  expect(router.state.location.hash).toBe("setting-currency");
});

test("a Settings row is found by the words the Settings search box knows it by", async () => {
  await search("dark");

  const row = await screen.findByRole("option", { name: /^Theme/u });

  expect(row.textContent).toBe("ThemeAppearance");
});

test("a List is found by its title, and its row opens that List", async () => {
  const { user, router } = await search("themed");

  await user.click(await screen.findByRole("option", { name: "Themed displays" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/lists/list-themed"));
});

test("Settings and Lists sit between the pages and the Orders", async () => {
  await search("wishlist");
  await screen.findByRole("option", { name: "Wishlist overflow" });

  expect(groupHeadings()).toEqual(["Navigate", "Actions", "Settings", "Lists", "Orders", "Items"]);
});

test("a query that matches no Settings row and no List shows neither group", async () => {
  await search("miku");
  await screen.findByText("No items matched “miku”");

  expect(groupHeadings()).toEqual(["Orders", "Items"]);
});
