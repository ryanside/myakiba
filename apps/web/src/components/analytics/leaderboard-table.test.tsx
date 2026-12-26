import { afterEach, expect, test } from "bun:test";
import { cleanup, screen } from "@testing-library/react";
import { renderInApp } from "../../../test/app-route";
import { LeaderboardTable } from "./leaderboard-table";

afterEach(cleanup);

const renderShops = (shop: string) =>
  renderInApp(
    <LeaderboardTable
      rankedBy="itemCount"
      rows={[{ shop, itemCount: 123, totalSpent: 1_234_567 }]}
      columns={["shop", "itemCount", "totalSpent"]}
      rowIdKey="shop"
    />,
  );

test("a name cut short by its column keeps the full name in its title", async () => {
  await renderShops("MandarakeOnline");
  expect(screen.getByTitle("MandarakeOnline").textContent).toBe("MandarakeOnline");
});

test("shows every row it is given and scales the bars to the largest", async () => {
  await renderInApp(
    <LeaderboardTable
      rankedBy="itemCount"
      rows={[
        { shop: "AmiAmi", itemCount: 8, totalSpent: 0 },
        { shop: "Mandarake", itemCount: 4, totalSpent: 0 },
        { shop: "Suruga-ya", itemCount: 2, totalSpent: 0 },
      ]}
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

test("tells screen readers which column the rows are ranked by, without an arrow", async () => {
  await renderShops("AmiAmi");
  const ranked = screen.getByRole("columnheader", { name: "Count" });
  const other = screen.getByRole("columnheader", { name: "Spent" });
  expect(ranked.getAttribute("aria-sort")).toBe("descending");
  expect(other.hasAttribute("aria-sort")).toBe(false);
  expect([ranked.innerHTML, other.innerHTML]).toEqual(["Count", "Spent"]);
});

test("dims only the figure the rows are not ranked by", async () => {
  await renderShops("AmiAmi");
  const ranked = screen.getByRole("cell", { name: "123" });
  const other = screen.getByRole("cell", { name: "¥12,346" });
  expect(ranked.classList.contains("text-muted-foreground")).toBe(false);
  expect(other.classList.contains("text-muted-foreground")).toBe(true);
});
