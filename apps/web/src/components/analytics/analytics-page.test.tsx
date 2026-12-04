import { afterEach, expect, test } from "bun:test";
import { act, cleanup, render, screen, within } from "@testing-library/react";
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
import { ENTRY_CATEGORIES } from "@myakiba/contracts/shared/constants";
import { Route as analyticsRoute } from "@/routes/(app)/analytics";

afterEach(cleanup);

const SECTIONS = [...ENTRY_CATEGORIES, "Shops", "Scales"] as const;
const COUNT_ORDER = ["most owned", "second", "cheapest"] as const;
const SPEND_ORDER = ["dearest", "most owned", "second"] as const;
const SPENT = { "most owned": 300, second: 200, cheapest: 100, dearest: 900 } as const;
const COUNT = { "most owned": 9, second: 5, cheapest: 4, dearest: 1 } as const;

const nameOf = (section: string, rank: keyof typeof SPENT) => `${section} ${rank}`;

function board<TRow>(section: string, row: (name: string, rank: keyof typeof SPENT) => TRow) {
  return {
    uniqueOwned: 4,
    topByCount: COUNT_ORDER.map((rank) => row(nameOf(section, rank), rank)),
    topBySpend: SPEND_ORDER.map((rank) => row(nameOf(section, rank), rank)),
  };
}

const figures = (rank: keyof typeof SPENT) => ({ itemCount: COUNT[rank], totalSpent: SPENT[rank] });

async function renderAnalytics() {
  const queryClient = new QueryClient();
  queryClient.setQueryData(["analytics"], {
    analytics: {
      entries: ENTRY_CATEGORIES.map((category) => ({
        category,
        ...board(category, (name, rank) => ({ entryId: name, name, ...figures(rank) })),
      })),
      shops: board("Shops", (shop, rank) => ({ shop, ...figures(rank) })),
      scales: board("Scales", (scale, rank) => ({ scale, ...figures(rank) })),
    },
  });
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: { user: { currency: "JPY", dateFormat: "MM/DD/YYYY" } } }),
  });
  const Page = analyticsRoute.options.component;
  if (!Page) throw new Error("the Analytics route has no component");
  const page = createRoute({ getParentRoute: () => app, path: "/", component: Page });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([page])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );
    await router.load();
  });
}

const shownNames = (table: HTMLElement) =>
  within(table)
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelectorAll("td")[1]?.textContent);

test("every Analytics section shows one table, in the count order until it is sorted by spend", async () => {
  await renderAnalytics();
  const tables = screen.getAllByRole("table");
  const user = userEvent.setup();

  expect(tables.map(shownNames)).toEqual(
    SECTIONS.map((section) => COUNT_ORDER.map((rank) => nameOf(section, rank))),
  );

  for (const table of tables) {
    await user.click(within(table).getByRole("button", { name: "Spent" }));
  }
  expect(tables.map(shownNames)).toEqual(
    SECTIONS.map((section) => SPEND_ORDER.map((rank) => nameOf(section, rank))),
  );
});

test("sorting one section by spend leaves the other sections in the count order", async () => {
  await renderAnalytics();
  const [artists, characters] = screen.getAllByRole("table");
  if (!artists || !characters) throw new Error("the Analytics page shows no sections");

  await userEvent.setup().click(within(characters).getByRole("button", { name: "Spent" }));

  expect([shownNames(artists), shownNames(characters)]).toEqual([
    COUNT_ORDER.map((rank) => nameOf("Artists", rank)),
    SPEND_ORDER.map((rank) => nameOf("Characters", rank)),
  ]);
});
