import { afterEach, expect, test } from "bun:test";
import type { ReactNode } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { LeaderboardTable } from "./leaderboard-table";

afterEach(cleanup);

async function renderInRouter(table: ReactNode) {
  const root = createRootRoute({ component: Outlet });
  const app = createRoute({
    getParentRoute: () => root,
    id: "(app)",
    component: Outlet,
    beforeLoad: () => ({ session: { user: { currency: "JPY", dateFormat: "MM/DD/YYYY" } } }),
  });
  const home = createRoute({ getParentRoute: () => app, path: "/", component: () => table });
  const router = createRouter({
    routeTree: root.addChildren([app.addChildren([home])]),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  await act(async () => {
    render(<RouterProvider router={router} />);
    await router.load();
  });
}

const renderShops = (shop: string) => {
  const rows = [{ shop, itemCount: 123, totalSpent: 1_234_567 }];
  return renderInRouter(
    <LeaderboardTable
      board={{ topByCount: rows, topBySpend: rows }}
      columns={["shop", "itemCount", "totalSpent"]}
      rowIdKey="shop"
    />,
  );
};

const shownShops = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => row.querySelectorAll("td")[1]?.textContent);

test("a name cut short by its column keeps the full name in its title", async () => {
  await renderShops("MandarakeOnline");
  expect(screen.getByTitle("MandarakeOnline").textContent).toBe("MandarakeOnline");
});

test("shows every row it is given and scales the bars to the largest", async () => {
  const rows = [
    { shop: "AmiAmi", itemCount: 8, totalSpent: 0 },
    { shop: "Mandarake", itemCount: 4, totalSpent: 0 },
    { shop: "Suruga-ya", itemCount: 2, totalSpent: 0 },
  ];
  await renderInRouter(
    <LeaderboardTable
      board={{ topByCount: rows, topBySpend: rows }}
      columns={["shop", "itemCount"]}
      rowIdKey="shop"
    />,
  );
  const bodyRows = screen.getAllByRole("row").slice(1);
  expect(bodyRows.map((row) => row.textContent)).toEqual([
    "1AmiAmi8",
    "2Mandarake4",
    "3Suruga-ya2",
  ]);
  const bars = bodyRows.map(
    (row) => row.querySelector<HTMLElement>("[aria-hidden] > span")?.style.width,
  );
  expect(bars).toEqual(["100%", "50%", "25%"]);
});

test("shows spending in the user's currency", async () => {
  await renderShops("AmiAmi");
  const [row] = screen.getAllByRole("row").slice(1);
  expect(row?.textContent).toBe("1AmiAmi123¥12,346");
});

test("ranks by count first and tells screen readers which column the rows are ranked by", async () => {
  await renderShops("AmiAmi");
  const sorts = ["Shop", "Count", "Spent"].map((name) =>
    screen.getByRole("columnheader", { name }).getAttribute("aria-sort"),
  );
  expect(sorts).toEqual([null, "descending", "none"]);
});

test("sorting by spend shows the spend ranking, and sorting by count brings the count ranking back", async () => {
  await renderInRouter(
    <LeaderboardTable
      board={{
        topByCount: [
          { shop: "AmiAmi", itemCount: 8, totalSpent: 100 },
          { shop: "Mandarake", itemCount: 4, totalSpent: 300 },
        ],
        topBySpend: [
          { shop: "Suruga-ya", itemCount: 1, totalSpent: 900 },
          { shop: "Mandarake", itemCount: 4, totalSpent: 300 },
        ],
      }}
      columns={["shop", "itemCount", "totalSpent"]}
      rowIdKey="shop"
    />,
  );
  const user = userEvent.setup();
  const sorts = () =>
    ["Count", "Spent"].map((name) =>
      screen.getByRole("columnheader", { name }).getAttribute("aria-sort"),
    );

  await user.click(screen.getByRole("button", { name: "Spent" }));
  expect(shownShops()).toEqual(["Suruga-ya", "Mandarake"]);
  expect(sorts()).toEqual(["none", "descending"]);

  await user.click(screen.getByRole("button", { name: "Spent" }));
  expect(shownShops()).toEqual(["Suruga-ya", "Mandarake"]);

  await user.click(screen.getByRole("button", { name: "Count" }));
  expect(shownShops()).toEqual(["AmiAmi", "Mandarake"]);
  expect(sorts()).toEqual(["descending", "none"]);
});

test("a sort button keeps keyboard focus when it changes the ranking", async () => {
  await renderShops("AmiAmi");
  const user = userEvent.setup();

  screen.getByRole("button", { name: "Spent" }).focus();
  await user.keyboard("{Enter}");
  expect(screen.getByRole("columnheader", { name: "Spent" }).getAttribute("aria-sort")).toBe(
    "descending",
  );
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Spent" }));

  await user.tab({ shift: true });
  await user.keyboard("{Enter}");
  expect(document.activeElement).toBe(screen.getByRole("button", { name: "Count" }));
});

test("a shift-click on a sort button ranks by its column, as a plain click does", async () => {
  await renderInRouter(
    <LeaderboardTable
      board={{
        topByCount: [{ shop: "AmiAmi", itemCount: 8, totalSpent: 100 }],
        topBySpend: [{ shop: "Suruga-ya", itemCount: 1, totalSpent: 900 }],
      }}
      columns={["shop", "itemCount", "totalSpent"]}
      rowIdKey="shop"
    />,
  );
  const user = userEvent.setup();

  await user.keyboard("{Shift>}");
  await user.click(screen.getByRole("button", { name: "Spent" }));
  await user.keyboard("{/Shift}");
  expect(shownShops()).toEqual(["Suruga-ya"]);
});

test("dims only the figure the rows are not ranked by", async () => {
  await renderShops("AmiAmi");
  const ranked = screen.getByRole("cell", { name: "123" });
  const other = screen.getByRole("cell", { name: "¥12,346" });
  expect(ranked.classList.contains("text-muted-foreground")).toBe(false);
  expect(other.classList.contains("text-muted-foreground")).toBe(true);
});
