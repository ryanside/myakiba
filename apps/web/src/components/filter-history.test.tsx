import { beforeEach, describe, expect, test } from "bun:test";
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route as analyticsSectionRoute } from "@/routes/(app)/analytics_.$sectionName";
import { Route as calendarRoute } from "@/routes/(app)/calendar";
import { Route as expensesRoute } from "@/routes/(app)/expenses";
import { Route as itemsRoute } from "@/routes/(app)/items";
import { Route as ordersRoute } from "@/routes/(app)/orders";
import { Route as wishlistRoute } from "@/routes/(app)/wishlist";
import { openFileRoutes, stubFetch } from "../../test/app-route";
import { runOnFakeTime } from "../../test/fake-time";

runOnFakeTime();

beforeEach(() => stubFetch(() => new Promise<Response>(() => {})));

const PAGES = [
  [analyticsSectionRoute, "/analytics_/$sectionName", "/analytics/$sectionName"],
  [calendarRoute, "/calendar", "/calendar"],
  [expensesRoute, "/expenses", "/expenses"],
  [itemsRoute, "/items", "/items"],
  [ordersRoute, "/orders", "/orders"],
  [wishlistRoute, "/wishlist", "/wishlist"],
] as const;

async function openFromStart(href: string) {
  const { router } = await openFileRoutes("/start", PAGES, ["/start"]);
  await screen.findByText("Page /start");
  await act(() => router.navigate({ href }));

  return { router, user: userEvent.setup({ delay: null }) };
}

type Opened = Awaited<ReturnType<typeof openFromStart>>;

async function pressBrowserBack({ router }: Opened) {
  await act(async () => {
    router.history.back();
  });
}

async function expectBackOnStart({ router }: Opened) {
  await waitFor(() => {
    expect(router.state.location.pathname).toBe("/start");
  });
}

describe("changing a page's own search state leaves Back pointing at the previous page", () => {
  test("analytics section search, then its Back link", async () => {
    const opened = await openFromStart("/analytics/artists");
    await opened.user.type(await screen.findByPlaceholderText("Search artists..."), "mi");
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ search: "mi" });
    });

    await opened.user.click(screen.getByRole("button", { name: "Back" }));

    await expectBackOnStart(opened);
  });

  test("orders search and Reset Filters, then browser Back", async () => {
    const opened = await openFromStart("/orders");
    await opened.user.type(await screen.findByPlaceholderText("Search"), "mi");
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ search: "mi" });
    });
    await opened.user.click(screen.getByRole("button", { name: "Reset Filters" }));
    await waitFor(() => {
      expect(opened.router.state.location.search).not.toHaveProperty("search");
    });

    await pressBrowserBack(opened);

    await expectBackOnStart(opened);
  });

  test("Item Database search, then browser Back", async () => {
    const opened = await openFromStart("/items");
    await opened.user.type(
      await screen.findByPlaceholderText("Search by title, MFC ID, or entry"),
      "mi",
    );
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ query: "mi" });
    });

    await pressBrowserBack(opened);

    await expectBackOnStart(opened);
  });

  test("Wishlist release filter, then browser Back", async () => {
    const opened = await openFromStart("/wishlist");
    await opened.user.click(await screen.findByRole("button", { name: "Upcoming" }));
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ releaseStatus: "upcoming" });
    });

    await pressBrowserBack(opened);

    await expectBackOnStart(opened);
  });

  test("Calendar month change, then browser Back", async () => {
    const opened = await openFromStart("/calendar?month=5&year=2026");
    await opened.user.click(await screen.findByRole("button", { name: "Next month" }));
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ month: 6 });
    });

    await pressBrowserBack(opened);

    await expectBackOnStart(opened);
  });

  test("Expenses date preset, then browser Back", async () => {
    const opened = await openFromStart("/expenses");
    await opened.user.click(await screen.findByRole("button", { name: "Last year" }));
    await waitFor(() => {
      expect(opened.router.state.location.search).toMatchObject({ range: "last-year" });
    });

    await pressBrowserBack(opened);

    await expectBackOnStart(opened);
  });
});

test("Calendar view tab still adds a history entry, so Back returns to the previous view", async () => {
  const opened = await openFromStart("/calendar?month=5&year=2026");
  await opened.user.click(await screen.findByRole("tab", { name: "Orders" }));
  await waitFor(() => {
    expect(opened.router.state.location.search).toMatchObject({ view: "orders" });
  });

  await pressBrowserBack(opened);

  await waitFor(() => {
    expect(opened.router.state.location).toMatchObject({
      pathname: "/calendar",
      search: { month: 5, year: 2026 },
    });
  });
  expect(opened.router.state.location.search).not.toHaveProperty("view");
});
