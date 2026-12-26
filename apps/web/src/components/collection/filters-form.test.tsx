import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { SuggestedEntriesResponse } from "@myakiba/contracts/search/schema";
import { Button } from "@/components/ui/button";
import { pickDay } from "../../../test/pick-day";
import FiltersForm from "./filters-form";

afterEach(cleanup);

function renderFilters(
  suggested: SuggestedEntriesResponse,
  {
    refetchFailed = false,
    currentFilters,
  }: { readonly refetchFailed?: boolean; readonly currentFilters?: CollectionFilters } = {},
) {
  const applied: CollectionFilters[] = [];
  const client = new QueryClient();
  client.setQueryData(["vocabulary"], { shops: [], tags: [], scales: [] });
  client.setQueryData(["entry-uses"], suggested);
  if (refetchFailed) {
    // A refetch that failed keeps the last counts beside its error.
    client
      .getQueryCache()
      .find({ queryKey: ["entry-uses"] })
      ?.setState({ status: "error", error: new Error("Failed to load your most used entries") });
  }
  render(
    <QueryClientProvider client={client}>
      <FiltersForm
        renderTrigger={<Button>Filters</Button>}
        currentFilters={currentFilters}
        onApplyFilters={(filters) => applied.push(filters)}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  return applied;
}

async function openEntries() {
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Filters" }));
  await user.click(await screen.findByText("Select entries..."));
  return user;
}

test("an empty entry search offers the most used entries, and picking one filters by it", async () => {
  const applied = renderFilters({
    entries: [
      { id: "entry-miku", name: "Hatsune Miku", category: "Characters", uses: 12 },
      { id: "entry-gsc", name: "Good Smile Company", category: "Companies", uses: 4 },
    ],
  });
  const user = await openEntries();

  const mostUsed = await screen.findByRole("group", { name: "Most used" });
  expect(
    within(mostUsed)
      .getAllByRole("option")
      .map((option) => option.textContent),
  ).toEqual(["Hatsune MikuCharacters12", "Good Smile CompanyCompanies4"]);
  expect(screen.queryByText("Type to search for entries")).toBeNull();

  await user.click(within(mostUsed).getByRole("option", { name: /Hatsune Miku/ }));
  expect(within(mostUsed).getByRole("option", { name: /Hatsune Miku/ }).dataset.checked).toBe(
    "true",
  );
  await user.click(within(mostUsed).getByRole("option", { name: /Good Smile Company/ }));
  await user.click(within(mostUsed).getByRole("option", { name: /Good Smile Company/ }));
  await user.keyboard("{Escape}");
  expect(await screen.findByText("Hatsune Miku")).toBeTruthy();

  await user.click(screen.getByRole("button", { name: "Apply Filters" }));
  expect(applied.map((filters) => filters.entries)).toEqual([["entry-miku"]]);
});

test("a user whose Collection uses no entries is asked to type", async () => {
  renderFilters({ entries: [] });
  await openEntries();

  expect(await screen.findByText("Type to search for entries")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Most used" })).toBeNull();
});

test("counts from before a failed refetch are not offered, since they may no longer match", async () => {
  renderFilters(
    { entries: [{ id: "entry-miku", name: "Hatsune Miku", category: "Characters", uses: 2 }] },
    { refetchFailed: true },
  );
  await openEntries();

  expect(await screen.findByText("Type to search for entries")).toBeTruthy();
  expect(screen.queryByRole("group", { name: "Most used" })).toBeNull();
});

test("each field of the dialog is a group named by its title", async () => {
  renderFilters({ entries: [] });
  await userEvent.setup().click(screen.getByRole("button", { name: "Filters" }));
  const dialog = within(await screen.findByRole("dialog"));
  const controlsOf = (title: string) =>
    [...dialog.getByRole("group", { name: title }).querySelectorAll("button, input")].map(
      (control) => control.textContent || control.getAttribute("placeholder"),
    );

  expect(
    Object.fromEntries(
      [
        "Shipping Method",
        "Condition",
        "Category",
        "Paid Price Range",
        "Entries",
        "Shop",
        "Scale",
        "Tags",
        "Payment Date",
        "Shipping Date",
        "Collection Date",
        "Release Date",
        "Release Price Range",
        "Release Price Currency",
      ].map((title) => [title, controlsOf(title)]),
    ),
  ).toEqual({
    "Shipping Method": ["Select shipping method"],
    Condition: ["Select condition"],
    Category: ["Select category"],
    "Paid Price Range": ["Min", "Max"],
    Entries: ["Select entries..."],
    Shop: ["Select shops"],
    Scale: ["Select scales"],
    Tags: ["Select tags"],
    "Payment Date": ["From", "To"],
    "Shipping Date": ["From", "To"],
    "Collection Date": ["From", "To"],
    "Release Date": ["From", "To"],
    "Release Price Range": ["Min", "Max"],
    "Release Price Currency": ["Select currency"],
  });
});

test("the release price fields show their one picked currency, and none otherwise", async () => {
  const applied = renderFilters(
    { entries: [] },
    { currentFilters: { relPriceMin: 1_000_000, relCurrency: ["JPY"] } },
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Filters" }));
  const range = within(await screen.findByRole("group", { name: "Release Price Range" }));
  const [min, max] = range.getAllByRole<HTMLInputElement>("textbox");
  if (!min || !max) throw new Error("the Release Price filter has no Min and Max");
  expect(min.value).toMatch(/^[\u00A5\uFFE5]10,000$/);

  await user.click(screen.getByRole("button", { name: "JPY" }));
  await user.click(await screen.findByRole("menuitemcheckbox", { name: "JPY" }));
  await user.keyboard("{Escape}");
  expect(min.value).toBe("10,000");
  await user.type(max, "15000.5");
  expect(max.value).toBe("15,000.5");

  await user.click(screen.getByRole("button", { name: "Apply Filters" }));
  expect(applied).toMatchObject([{ relPriceMin: 1_000_000, relPriceMax: 1_500_050 }]);
});

test("both ends of every date range reach the filter they are labelled with", async () => {
  const march = "2026-03-01";
  const currentFilters = {
    payDateStart: march,
    payDateEnd: march,
    shipDateStart: march,
    shipDateEnd: march,
    colDateStart: march,
    colDateEnd: march,
    relDateStart: march,
    relDateEnd: march,
  };
  const applied = renderFilters({ entries: [] }, { currentFilters });
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("button", { name: "Filters" }));
  const dialog = within(await screen.findByRole("dialog"));
  for (const [title, from, to] of [
    ["Payment Date", 4, 5],
    ["Shipping Date", 6, 7],
    ["Collection Date", 8, 9],
    ["Release Date", 10, 11],
  ] as const) {
    const range = within(dialog.getByRole("group", { name: title }));
    await pickDay(user, range.getByRole("button", { name: /^From/ }), `March ${from}th, 2026`);
    await pickDay(user, range.getByRole("button", { name: /^To/ }), `March ${to}th, 2026`);
  }
  await user.click(dialog.getByRole("button", { name: "Apply Filters" }));

  expect(applied).toMatchObject([
    {
      payDateStart: "2026-03-04",
      payDateEnd: "2026-03-05",
      shipDateStart: "2026-03-06",
      shipDateEnd: "2026-03-07",
      colDateStart: "2026-03-08",
      colDateEnd: "2026-03-09",
      relDateStart: "2026-03-10",
      relDateEnd: "2026-03-11",
    },
  ]);
});
