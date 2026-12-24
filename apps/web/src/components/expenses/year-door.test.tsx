import { afterAll, afterEach, beforeAll, expect, jest, spyOn, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import type { ExpenseScope } from "@myakiba/contracts/expenses/schema";
import { Route as expensesRoute } from "@/routes/(app)/expenses";

const realFetch = globalThis.fetch;
const requests: URL[] = [];

function months(firstYear: number, lastYear: number) {
  return Array.from({ length: (lastYear - firstYear + 1) * 12 }, (_, index) => ({
    month: `${firstYear + Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`,
    spend: 1000,
  }));
}

function answer(url: URL) {
  if (url.pathname === "/api/expenses/filter-options") {
    return { shopOptions: ["AmiAmi", "Mandarake"] };
  }
  if (url.pathname === "/api/expenses/shops") return { items: [], totalCount: 0 };
  const dateStart = url.searchParams.get("dateStart");
  const year = dateStart ? Number(dateStart.slice(0, 4)) : undefined;
  const series = year ? months(year, year) : months(2022, 2026);
  const spend = series.length * 1000;
  return {
    headline: { spend, undatedSpend: { orders: 0, items: 0 } },
    summary: { spend },
    kpis: {
      itemCount: 1,
      averageItemCost: 1000,
      shopCount: 1,
      paidOrderCount: 1,
      orderItemCount: 1,
      unpaidOrderCount: 0,
      unpaidCosts: 0,
      chargedOrderCount: 1,
      freeOrderCount: 0,
      averageShipping: 1000,
    },
    breakdown: [],
    months: series,
  };
}

beforeAll(() => {
  jest.setSystemTime(new Date(2026, 11, 18, 12));
  // The chart lays out in a 700 by 200 box, and each axis label measures like a short word.
  spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    return this instanceof SVGElement ? new DOMRect(0, 0, 30, 12) : new DOMRect(0, 0, 700, 200);
  });
  globalThis.fetch = Object.assign(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(new Request(input, init).url);
      requests.push(url);
      return Response.json(answer(url));
    },
    { preconnect: realFetch.preconnect },
  );
});

const queryClients: QueryClient[] = [];
afterEach(() => {
  cleanup();
  requests.length = 0;
  for (const client of queryClients.splice(0)) client.clear();
});
afterAll(() => {
  globalThis.fetch = realFetch;
  jest.setSystemTime();
});

const session = { user: { currency: "USD", dateFormat: "MM/DD/YYYY", username: "test" } };
const root = createRootRoute({ component: Outlet });
const app = createRoute({
  getParentRoute: () => root,
  id: "(app)",
  component: Outlet,
  beforeLoad: () => ({ session }),
});
// The generated route tree places the file route the same way, under an (app) route without its session check.
Object.assign(expensesRoute.options, {
  id: "/expenses",
  path: "/expenses",
  getParentRoute: () => app,
});
const routeTree = root.addChildren([app.addChildren([expensesRoute])]);

async function openExpenses(href: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  queryClients.push(queryClient);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [href] }),
    context: { queryClient },
  });
  await router.load();
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { router, queryClient };
}

const ranges = () =>
  screen
    .getAllByRole("button")
    .filter((button) => button.getAttribute("aria-pressed") !== null)
    .map(
      (button) =>
        `${button.textContent}${button.getAttribute("aria-pressed") === "true" ? "*" : ""}`,
    );

const readDates = (path: string) =>
  requests
    .filter((url) => url.pathname === path)
    .map((url) => `${url.searchParams.get("dateStart")}..${url.searchParams.get("dateEnd")}`);

const yearDoor = (year: string) => screen.findByRole("button", { name: year });

const TAB_SUBJECTS = {
  collection: "Collection Spend",
  orders: "Order Spend",
  shipping: "Shipping Spend",
} satisfies Record<ExpenseScope, string>;

for (const tab of ["collection", "orders", "shipping"] as const) {
  test(`on the ${tab} tab a click on an older year opens that whole year and keeps the Shop`, async () => {
    const tabQuery = tab === "collection" ? "" : `&tab=${tab}`;
    const { router } = await openExpenses(
      `/expenses?range=%22all-time%22&shop=%5B%22AmiAmi%22%5D${tabQuery}`,
    );

    fireEvent.click(await yearDoor("2023"));

    await waitFor(() => {
      expect(router.state.location.search).toMatchObject({ range: 2023, shop: ["AmiAmi"] });
    });
    expect(router.state.location.search.tab).toBe(tab === "collection" ? undefined : tab);
    await waitFor(() => {
      expect(readDates(`/api/expenses/${tab}`)).toContain("2023-01-01..2023-12-31");
      expect(readDates("/api/expenses/shops")).toContain("2023-01-01..2023-12-31");
    });
    const yearRead = requests.find(
      (url) =>
        url.pathname === `/api/expenses/${tab}` &&
        url.searchParams.get("dateStart") === "2023-01-01",
    );
    expect(yearRead?.searchParams.getAll("shop")).toEqual(["AmiAmi"]);
    expect(ranges()).toEqual(["This year", "Last year", "2023*", "All time"]);
    await waitFor(() => {
      expect(screen.getByRole("figure").getAttribute("aria-label")).toBe(
        `${TAB_SUBJECTS[tab]} by month`,
      );
    });
    expect(screen.queryByRole("button", { name: "2024" })).toBeNull();
  });
}

test("the current year's door selects This year and the previous year's selects Last year", async () => {
  const { router } = await openExpenses("/expenses?range=%22all-time%22");

  fireEvent.click(await yearDoor("2026"));
  await waitFor(() => {
    expect(ranges()).toEqual(["This year*", "Last year", "All time"]);
  });
  expect(router.state.location.search).toEqual({});

  fireEvent.click(screen.getByRole("button", { name: "All time" }));
  fireEvent.click(await yearDoor("2025"));
  await waitFor(() => {
    expect(ranges()).toEqual(["This year", "Last year*", "All time"]);
  });
  expect(router.state.location.search).toEqual({ range: "last-year" });
});

test("choosing All time from an opened year shows the yearly bars again", async () => {
  await openExpenses("/expenses?range=2023");
  await waitFor(() => {
    expect(ranges()).toEqual(["This year", "Last year", "2023*", "All time"]);
  });

  fireEvent.click(screen.getByRole("button", { name: "All time" }));

  await waitFor(() => {
    expect(ranges()).toEqual(["This year", "Last year", "All time*"]);
  });
  expect(await yearDoor("2022")).toBeTruthy();
  expect(screen.getByRole("figure").getAttribute("aria-label")).toBe("Collection Spend by year");
});

test("Enter on a year opens it and puts focus on the selected choice in the preset row", async () => {
  await openExpenses("/expenses?range=%22all-time%22");

  const door = await yearDoor("2023");
  act(() => door.focus());
  fireEvent.keyDown(door, { key: "Enter" });

  await waitFor(() => {
    expect(document.activeElement?.textContent).toBe("2023");
    expect(document.activeElement?.getAttribute("aria-pressed")).toBe("true");
  });
});

test("an opened year in the URL reloads as that year, read under the key the loader preloaded", async () => {
  const { queryClient } = await openExpenses("/expenses?range=2023");

  expect(
    queryClient
      .getQueryCache()
      .findAll({ queryKey: ["expenses", "collection"] })
      .map((query) => query.queryKey),
  ).toEqual([["expenses", "collection", { dateStart: "2023-01-01", dateEnd: "2023-12-31" }]]);
  await waitFor(() => {
    expect(ranges()).toEqual(["This year", "Last year", "2023*", "All time"]);
    expect(screen.getByRole("figure").getAttribute("aria-label")).toBe("Collection Spend by month");
  });
  expect(readDates("/api/expenses/collection")).toEqual(["2023-01-01..2023-12-31"]);
});

test("a year in the URL that is not an older four-digit year falls back to the preset it means or to This year, leaving focus alone", async () => {
  const cases = [
    ["%22abc%22", ["This year*", "Last year", "All time"], "2026-01-01..2026-12-31"],
    ["20245", ["This year*", "Last year", "All time"], "2026-01-01..2026-12-31"],
    ["2026", ["This year*", "Last year", "All time"], "2026-01-01..2026-12-31"],
    ["2025", ["This year", "Last year*", "All time"], "2025-01-01..2025-12-31"],
  ] as const;
  for (const [range, shown, dates] of cases) {
    await openExpenses(`/expenses?range=${range}`);
    await waitFor(() => {
      expect(ranges()).toEqual([...shown]);
    });
    expect(readDates("/api/expenses/collection")).toEqual([dates]);
    expect(document.activeElement).toBe(document.body);
    cleanup();
    requests.length = 0;
  }
});
