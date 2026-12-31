import { afterEach, beforeEach, expect, jest, mock, test } from "bun:test";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { itemDatabaseSearchSchema } from "@myakiba/contracts/search/schema";
import type { SearchCommandData } from "@myakiba/contracts/search/schema";
import * as z from "zod";
import { APP_COMMAND_NAVIGATION_ITEMS } from "@/lib/app-navigation";
import { stopFakeTime } from "../../../test/fake-time";

const LISTS = [
  { listId: "list-themed", listTitle: "Themed displays" },
  { listId: "list-wishlist", listTitle: "Wishlist overflow" },
];
const NOTHING: SearchCommandData = {
  itemResults: [],
  characterResults: [],
  orderResults: [],
  listResults: [],
};
const MIKU: SearchCommandData = {
  ...NOTHING,
  orderResults: [
    {
      orderId: "order-1",
      orderTitle: "Miku preorder",
      itemImages: [],
      shop: "Miku",
      status: "Shipped",
      paid: false,
    },
    {
      orderId: "order-2",
      orderTitle: "Miku and Rin",
      itemImages: [],
      shop: "",
      status: "Ordered",
      paid: true,
    },
  ],
  itemResults: [
    {
      itemId: "item-1",
      externalId: 186,
      title: "Miku",
      image: null,
      category: "Prepainted",
      collectionCount: 0,
      onOrderCount: 0,
      wishlisted: true,
    },
  ],
  characterResults: [
    { entryId: "entry-1", name: "Miku", ownedCount: 2 },
    { entryId: "entry-2", name: "Miku Nakano", ownedCount: 0 },
  ],
};
const SHOPS = [
  { value: "Miku", uses: 4, ownedUses: 1, orderUses: 3, lastUsedAt: "2026-01-01T00:00:00.000Z" },
  { value: "Loose Shop", uses: 1, ownedUses: 1, orderUses: 0, lastUsedAt: "2026-01-01T00:00:00Z" },
];

type Answer =
  | { readonly data: { readonly searchData: SearchCommandData }; readonly error: null }
  | { readonly data: null; readonly error: { readonly status: number; readonly value: string } };

let answerSearch: (search: string) => Promise<Answer>;

beforeEach(() => {
  jest.useFakeTimers();
  answerSearch = async (search) => ({
    data: {
      searchData: {
        ...(search === "miku" ? MIKU : NOTHING),
        listResults: LISTS.filter(({ listTitle }) =>
          listTitle.toLowerCase().includes(search.toLowerCase()),
        ),
      },
    },
    error: null,
  });
});

await mock.module("@/lib/treaty-client", () => ({
  app: {
    api: {
      search: {
        command: {
          get: ({ query }: { readonly query: { readonly search: string } }) =>
            answerSearch(query.search),
        },
      },
      vocabulary: {
        get: async () => ({ data: { shops: SHOPS, tags: [], scales: [] }, error: null }),
      },
    },
  },
}));

const { AppCommand } = await import("./app-command");

afterEach(() => {
  stopFakeTime();
  onlineManager.setOnline(true);
});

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
    routeTree: root.addChildren([
      settings,
      ...["/", "/lists/$listId", "/orders", "/orders/$id", "/items", "/item/$externalId"].map(page),
      page("/collection"),
      page("/calendar"),
    ]),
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

async function searchFor(text: string) {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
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
  const { user, router } = await searchFor("currency");
  const row = await screen.findByRole("option", { name: /^Currency/u });
  expect(row.textContent).toBe("CurrencyPreferences");

  await user.keyboard("{Enter}");

  await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  expect(router.state.location.search).toEqual({ section: "preferences" });
  expect(router.state.location.hash).toBe("setting-currency");
});

test("a Settings row is found by the words the Settings search box knows it by", async () => {
  await searchFor("dark");

  const row = await screen.findByRole("option", { name: /^Theme/u });

  expect(row.textContent).toBe("ThemeAppearance");
});

test("a List is found by its title, and its row opens that List", async () => {
  const { user, router } = await searchFor("themed");

  await user.click(await screen.findByRole("option", { name: "Themed displays" }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/lists/list-themed"));
});

test("the groups come in one order", async () => {
  answerSearch = async () => ({
    data: { searchData: { ...MIKU, listResults: LISTS } },
    error: null,
  });

  await searchFor("wishlist");
  await screen.findByRole("option", { name: "Wishlist overflow" });

  expect(groupHeadings()).toEqual([
    "Pages",
    "Lists",
    "Orders",
    "Items",
    "Characters",
    "Settings",
    "More pages",
  ]);
});

test.each(["Rem", "Light", "Mon", "Red", "レム"])(
  "Enter on %s opens the first result, not a page or setting it finds by another word",
  async (name) => {
    answerSearch = async () => ({ data: { searchData: MIKU }, error: null });
    const { user, router } = await searchFor(name);
    await screen.findByRole("option", { name: /^Miku preorder/u });

    await user.keyboard("{Enter}");

    await waitFor(() => expect(router.state.location.pathname).toBe("/orders/order-1"));
  },
);

test("Enter opens a page whose name starts with the search, even while results load", async () => {
  answerSearch = () => new Promise(() => {});
  const { router } = await searchFor("cal{Enter}");

  await waitFor(() => expect(router.state.location.pathname).toBe("/calendar"));
});

test("Enter opens no setting while results load", async () => {
  answerSearch = () => new Promise(() => {});
  const { router } = await searchFor("dark{Enter}");

  await screen.findByText("Searching…");
  expect(groupHeadings()).toEqual([]);
  expect(router.state.location.pathname).toBe("/");
});

test("a search with no letter or number finds no page", async () => {
  await searchFor("・");

  await screen.findByText("No results found.");
});

test("a group with no match does not show", async () => {
  await searchFor("loose");
  await screen.findByRole("option", { name: /^Loose Shop/u });
  expect(groupHeadings()).toEqual(["Shops"]);
});

const optionTexts = () => screen.getAllByRole("option").map((option) => option.textContent);

test("each kind of result says what the collector has of it, and never an id", async () => {
  await searchFor("miku");
  await screen.findByRole("option", { name: /^Miku preorder/u });

  expect(groupHeadings()).toEqual(["Orders", "Items", "Characters", "Shops"]);
  expect(optionTexts()).toEqual([
    "Miku preorderMikuShippedUnpaid",
    "Miku and RinOrderedPaid",
    "View all orders",
    "MikuPrepainted",
    "View all items",
    "Miku2 in Collection",
    "Miku NakanoIn Item Database",
    "Miku3 in Orders",
  ]);
});

test("an Item's category has its own color, and only the payment is a badge", async () => {
  await searchFor("miku");
  await screen.findByRole("option", { name: /^Miku preorder/u });

  expect(screen.getByText("Prepainted").style.color).toBe("var(--mfc-category-prepainted)");
  const badges = [...document.querySelectorAll("[data-slot=badge]")].map(
    (badge) => badge.textContent,
  );
  expect(badges).toEqual(["Unpaid", "Paid"]);
});

test("with no search the pages are the only group, with no heading", async () => {
  await searchFor(" ");

  expect(optionTexts()).toEqual([
    ...APP_COMMAND_NAVIGATION_ITEMS.map(({ title }) => title),
    "Add items",
  ]);
  expect(groupHeadings()).toEqual([]);
});

test.each([
  ["Orders", "Miku preorder", "/orders/order-1", {}],
  ["Orders", "View all orders", "/orders", { search: "miku" }],
  ["Items", "Miku", "/item/186", {}],
  ["Items", "View all items", "/items", { query: "miku" }],
  ["Characters", "Miku", "/collection", { entries: ["entry-1"] }],
  ["Characters", "Miku Nakano", "/items", { query: "Miku Nakano" }],
  ["Shops", "Miku", "/orders", { shop: ["Miku"] }],
])("in %s the arrow keys and Enter open %s", async (heading, title, pathname, searchParams) => {
  const { user, router } = await searchFor("miku");
  const group = await screen.findByRole("group", { name: heading });
  const row = within(group).getByText(title).closest<HTMLElement>("[role=option]");
  if (!row) throw new Error(`${title} is not in a row`);
  const position = screen.getAllByRole("option").indexOf(row);

  await user.keyboard(`${"{ArrowDown}".repeat(position)}{Enter}`);

  await waitFor(() => expect(router.state.location.pathname).toBe(pathname));
  expect<unknown>(router.state.location.search).toEqual(searchParams);
});

test("while the search loads, nothing is there to open, and then the first result is chosen", async () => {
  const answer = answerSearch;
  const { promise: loading, resolve: load } = Promise.withResolvers<"loaded">();
  answerSearch = async (text) => {
    await loading;
    return answer(text);
  };
  await searchFor("miku");
  await screen.findByText("Searching…");
  expect(groupHeadings()).toEqual([]);

  load("loaded");

  const first = await screen.findByRole("option", { name: /^Miku preorder/u });
  await waitFor(() => expect(first.getAttribute("aria-selected")).toBe("true"));
});

test("a search that finds nothing says so once and offers no page", async () => {
  await searchFor("zzz");

  await screen.findByText("No results found.");
  expect(screen.queryAllByRole("option")).toEqual([]);
});

test.each([
  ["View all items", /^View all items/u],
  ["a character no Owned Item has", /In Item Database$/u],
])("a name longer than the Item Database page takes still opens it from %s", async (_, option) => {
  const longName = "m".repeat(300);
  answerSearch = async () => ({
    data: {
      searchData: {
        ...MIKU,
        characterResults: [{ entryId: "entry-3", name: longName, ownedCount: 0 }],
      },
    },
    error: null,
  });
  const { user, router } = await searchFor("m");
  await user.paste(longName);
  await user.click(await screen.findByRole("option", { name: option }));

  await waitFor(() => expect(router.state.location.pathname).toBe("/items"));
  expect(itemDatabaseSearchSchema.parse(router.state.location.search).query).toMatch(/^m+$/u);
});

test("a search that fails says so once and still finds Shops", async () => {
  answerSearch = async () => ({ data: null, error: { status: 500, value: "Failed to search" } });
  await searchFor("loose");

  await screen.findByText("Could not search");
  expect(await screen.findByRole("option", { name: /^Loose Shop/u })).toBeDefined();
});

test("a search made offline says it could not run, and runs once back online", async () => {
  onlineManager.setOnline(false);
  await searchFor("miku");

  await screen.findByText("Could not search");
  expect(screen.queryByText("No results found.")).toBeNull();

  onlineManager.setOnline(true);

  await screen.findByRole("option", { name: /^Miku preorder/u });
  expect(screen.queryByText("Could not search")).toBeNull();
});

test("the palette's name and description are on the page only while it is open", async () => {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  renderPalette();
  const search = await screen.findByRole("button", { name: "Search" });
  expect(screen.queryByText("Global Command Palette")).toBeNull();

  await user.click(search);
  expect(await screen.findByRole("dialog", { name: "Global Command Palette" })).toBeTruthy();
});

test("the shortcut that closes the palette clears its search, as Escape does", async () => {
  const { user } = await searchFor("miku");

  await user.keyboard("{Meta>}k{/Meta}");
  await user.keyboard("{Meta>}k{/Meta}");

  const input = await screen.findByRole<HTMLInputElement>("combobox");
  expect(input.value).toBe("");
});
