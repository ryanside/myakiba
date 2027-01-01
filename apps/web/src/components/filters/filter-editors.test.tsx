import { beforeEach, expect, jest, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import { runOnFakeTime } from "../../../test/fake-time";
import {
  checkedTexts,
  openFilterPage,
  optionTexts,
  shopTerm,
  tagTerm,
} from "../../../test/filter-page";
import { shownMoney } from "../../../test/money-text";
import { pickDay } from "../../../test/pick-day";

runOnFakeTime();
beforeEach(() => {
  jest.setSystemTime(new Date(2026, 2, 15, 12));
});

const SHOPS = [shopTerm("AmiAmi", 3, 2), shopTerm("amiami", 1, 0), shopTerm("Mandarake", 0, 1)];

const option = (inside: HTMLElement, name: string | RegExp) =>
  within(inside).getByRole("option", { name });
const field = (inside: HTMLElement, label: string) =>
  within(inside).getByLabelText<HTMLInputElement>(label);
const clearButton = (inside: HTMLElement) =>
  within(inside).getByRole<HTMLButtonElement>("button", { name: "Clear" });

test("the Shop filter lists the shops its records use, with their counts, and keeps a chosen shop no longer saved", async () => {
  const page = await openFilterPage('/orders?shop=["Gone+Shop","Mandarake"]', {
    vocabulary: { shops: SHOPS },
  });
  const shop = await page.openField("Shop");
  expect(optionTexts(shop)).toEqual(["Gone Shop", "Mandarake1", "AmiAmi2"]);

  await page.user.click(option(shop, "Gone Shop"));

  await waitFor(() => expect(page.filters()).toEqual({ shop: ["Mandarake"] }));
  expect(optionTexts(shop)).toEqual(["Gone Shop", "Mandarake1", "AmiAmi2"]);
});

test.each([
  ["orders", ["Unassigned3", "AmiAmi2", "Mandarake1"], [""]],
  ["collection", ["AmiAmi3", "amiami1"], ["AmiAmi"]],
])(
  "the Shop filter of %s offers Unassigned when a record has no Shop",
  async (path, listed, chosen) => {
    const page = await openFilterPage(`/${path}`, {
      vocabulary: { shops: SHOPS, unassignedShop: { ownedUses: 0, orderUses: 3 } },
    });
    const shop = await page.openField("Shop");
    expect(optionTexts(shop)).toEqual(listed);

    const [first] = within(shop).getAllByRole("option");
    if (!first) throw new Error("the Shop filter lists nothing");
    await page.user.click(first);

    await waitFor(() => expect(page.filters()).toEqual({ shop: chosen }));
  },
);

test("the Tags filter lists each spelling by its Owned count, most first", async () => {
  const page = await openFilterPage("/collection", {
    vocabulary: {
      tags: [
        { ...tagTerm("limited", 1), uses: 5 },
        tagTerm("Favorite", 2),
        tagTerm("favorite", 1),
        { ...tagTerm("preorder only", 0), uses: 1 },
      ],
    },
  });

  expect(optionTexts(await page.openField("Tags"))).toEqual(["Favorite2", "limited1", "favorite1"]);
});

test("the Scale filter names the no-scale value and picks the stored one", async () => {
  const page = await openFilterPage("/collection", {
    vocabulary: {
      scales: [
        { value: "1/7", ownedUses: 3 },
        { value: "n/a", ownedUses: 1 },
      ],
    },
  });
  const scale = await page.openField("Scale");
  expect(optionTexts(scale)).toEqual(["1/73", "n/a (non-scale)1"]);

  await page.user.click(option(scale, /non-scale/));

  await waitFor(() => expect(page.filters()).toEqual({ scale: ["n/a"] }));
});

test("a list of 7 or fewer has no search", async () => {
  const page = await openFilterPage("/orders", { vocabulary: { shops: SHOPS } });

  expect(within(await page.openField("Shop")).queryByRole("combobox")).toBeNull();
});

test("a longer list has a search, which lists names that start with the text first", async () => {
  const names = ["Solaris", "AmiAmi", "Suruga-ya", "Mandarake", "Big Ami", "HLJ", "Tenso", "AmiYa"];
  const shops = names.map((name, index) => shopTerm(name, 20 - index));
  const page = await openFilterPage("/orders", { vocabulary: { shops } });
  const shop = await page.openField("Shop");

  await page.user.keyboard("ami");
  expect(optionTexts(shop)).toEqual(["AmiAmi19", "AmiYa13", "Big Ami16"]);
  await page.user.keyboard("zzz");
  expect(within(shop).getByText("Nothing found")).toBeTruthy();
});

test("only a field of saved values says that they did not load", async () => {
  const page = await openFilterPage("/orders", { vocabulary: "fails" });
  const method = await page.openField("Shipping Method");
  await within(method).findByRole("option", { name: "EMS" });
  expect(within(method).queryByText(/Couldn't load/)).toBeNull();

  await page.user.click(within(method).getByRole("button", { name: "Back to all filters" }));
  await page.user.click(within(await page.popup("Filters")).getByText("Shop"));
  expect(
    await within(await page.popup("Shop")).findByText("Couldn't load your shops"),
  ).toBeTruthy();
});

test("a field with nothing saved says so", async () => {
  const page = await openFilterPage("/collection");

  expect(within(await page.openField("Tags")).getByText("No tags yet")).toBeTruthy();
});

test("Clear is off while the filter is empty, and clears only its own filter", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]&paid=false&totalMin=100', {
    vocabulary: { shops: SHOPS },
  });
  const shop = await page.openField("Shop");

  await page.user.click(clearButton(shop));

  await waitFor(() => expect(page.filters()).toEqual({ paid: false, totalMin: 100 }));
  expect(clearButton(shop).disabled).toBe(true);
  expect(checkedTexts(shop)).toEqual([]);
});

const shownDays = (inside: HTMLElement) =>
  ["From", "To"].map((end) => field(inside, end).textContent);

test.each([
  ["/orders", "Release Date", ["This month", "Next month", "This year", "Next year"]],
  ["/collection", "Release Date", ["This month", "Last month", "This year", "Last year"]],
  ["/orders", "Order Date", ["Last 30 days", "This month", "Last month", "This year", "Last year"]],
])("%s offers its named ranges for %s", async (url, title, presets) => {
  const page = await openFilterPage(url);

  expect(optionTexts(await page.openField(title))).toEqual(presets);
});

test("a named range filters by its days, shows them, and a second press clears it", async () => {
  const page = await openFilterPage("/orders");
  const dates = await page.openField("Order Date");

  await page.user.click(option(dates, "Last month"));
  await waitFor(() =>
    expect(page.filters()).toEqual({ orderDateStart: "2026-02-01", orderDateEnd: "2026-02-28" }),
  );
  expect(checkedTexts(dates)).toEqual(["Last month"]);
  expect(shownDays(dates)).toEqual(["Any, Feb 1, 2026", "Any, Feb 28, 2026"]);
  expect(page.chips()).toEqual(["Order Date: Last month"]);

  await page.user.click(option(dates, "Last month"));
  await waitFor(() => expect(page.filters()).toEqual({}));
});

test("This month replaces a typed Release Date range and follows the calendar", async () => {
  const page = await openFilterPage(
    "/orders?releaseDateStart=2026-01-01&releaseDateEnd=2026-01-31",
  );
  const dates = await page.openField("Release Date");

  await page.user.click(option(dates, "This month"));

  await waitFor(() => expect(page.filters()).toEqual({ releaseMonth: "this" }));
  expect(shownDays(dates)).toEqual(["Any, Mar 1, 2026", "Any, Mar 31, 2026"]);
});

test("pressing the chosen month again leaves Release Date open", async () => {
  const page = await openFilterPage("/orders?releaseMonth=next");
  const dates = await page.openField("Release Date");
  expect(checkedTexts(dates)).toEqual(["Next month"]);

  await page.user.click(option(dates, "Next month"));

  await waitFor(() => expect(page.filters()).toEqual({}));
});

test("picking a Release Date day replaces the month and keeps the menu open", async () => {
  const page = await openFilterPage("/orders?releaseMonth=this");
  const dates = await page.openField("Release Date");

  await pickDay(page.user, field(dates, "From"), "March 15th, 2026");

  await waitFor(() =>
    expect(page.filters()).toEqual({
      releaseDateStart: "2026-03-15",
      releaseDateEnd: "2026-03-31",
    }),
  );
  expect(dates.isConnected).toBe(true);
});

test.each([
  [
    "/orders",
    [
      ["Release Date", "releaseDateStart", "releaseDateEnd"],
      ["Order Date", "orderDateStart", "orderDateEnd"],
      ["Payment Date", "payDateStart", "payDateEnd"],
      ["Shipping Date", "shipDateStart", "shipDateEnd"],
      ["Collection Date", "colDateStart", "colDateEnd"],
    ],
  ],
  [
    "/collection",
    [
      ["Release Date", "relDateStart", "relDateEnd"],
      ["Payment Date", "payDateStart", "payDateEnd"],
      ["Shipping Date", "shipDateStart", "shipDateEnd"],
      ["Collection Date", "colDateStart", "colDateEnd"],
    ],
  ],
] as const)(
  "on %s both ends of every date range reach the filter they are labelled with",
  async (url, ranges) => {
    const page = await openFilterPage(url);
    for (const [title, start, end] of ranges) {
      const dates = await page.openField(title);
      await pickDay(page.user, field(dates, "From"), "March 4th, 2026");
      await pickDay(page.user, field(dates, "To"), "March 5th, 2026");
      await waitFor(() =>
        expect(page.filters()).toMatchObject({ [start]: "2026-03-04", [end]: "2026-03-05" }),
      );
      await page.user.keyboard("{Escape}{Escape}");
      await page.closed();
    }
    expect(Object.keys(page.filters())).toHaveLength(ranges.length * 2);
  },
);

test("a From after To says so and does not filter until the range is the right way round", async () => {
  const page = await openFilterPage("/orders?orderDateStart=2026-03-01&orderDateEnd=2026-03-05");
  const before = page.filters();
  const dates = await page.openField("Order Date");

  await pickDay(page.user, field(dates, "From"), "March 10th, 2026");
  expect(within(dates).getByRole("alert").textContent).toBe("From is after To");
  expect(page.filters()).toEqual(before);

  await pickDay(page.user, field(dates, "To"), "March 12th, 2026");
  await waitFor(() =>
    expect(page.filters()).toEqual({ orderDateStart: "2026-03-10", orderDateEnd: "2026-03-12" }),
  );
  expect(within(dates).queryByRole("alert")).toBeNull();
});

test("Escape in an open calendar closes only the calendar", async () => {
  const page = await openFilterPage("/orders");
  const dates = await page.openField("Order Date");
  await page.user.click(field(dates, "From"));
  await screen.findByRole("grid");

  await page.user.keyboard("{Escape}");

  await waitFor(() => expect(screen.queryByRole("grid")).toBeNull());
  expect(screen.getByRole("dialog", { name: "Order Date" })).toBe(dates);
});

test.each([
  ["Enter", "{Enter}"],
  ["Tab", "{Tab}"],
  ["Escape", "{Escape}"],
])("a typed amount filters on %s and not before", async (_name, key) => {
  const page = await openFilterPage("/orders");
  const total = await page.openField("Total");
  expect(document.activeElement).toBe(field(total, "Min"));

  await page.user.keyboard("12.5");
  expect(page.filters()).toEqual({});
  await page.user.keyboard(key);

  await waitFor(() => expect(page.filters()).toEqual({ totalMin: 1250 }));
});

test("a typed amount filters when a click elsewhere closes the menu", async () => {
  const page = await openFilterPage("/collection");
  await page.openField("Price");
  await page.user.keyboard("{Tab}80");

  await page.user.click(document.body);

  await page.closed();
  await waitFor(() => expect(page.filters()).toEqual({ paidMax: 8000 }));
  expect(page.chips()).toEqual(["Price: $80.00 or less"]);
});

test.each([
  ["a Min above Max", "60", "Min is above Max"],
  ["an amount that cannot be read", "99999999999999999999", "Enter an amount"],
])("%s says so and does not filter", async (_name, typed, message) => {
  const page = await openFilterPage("/orders?totalMax=5000");
  const total = await page.openField("Total");

  await page.user.keyboard(`${typed}{Enter}`);
  expect(within(total).getByRole("alert").textContent).toContain(message);
  expect(page.filters()).toEqual({ totalMax: 5000 });

  await page.user.clear(field(total, "Min"));
  await page.user.keyboard("40{Enter}");
  await waitFor(() => expect(page.filters()).toEqual({ totalMin: 4000, totalMax: 5000 }));
  expect(within(total).queryByRole("alert")).toBeNull();
});

test("Clear empties both amounts, a typed one too", async () => {
  const page = await openFilterPage("/orders?shippingFeeMin=500");
  const fee = await page.openField("Shipping Fee");
  expect(shownMoney(field(fee, "Min"))).toBe("$5.00");
  await page.user.type(field(fee, "Max"), "9");

  await page.user.click(clearButton(fee));

  await waitFor(() => expect(page.filters()).toEqual({}));
  expect([field(fee, "Min").value, field(fee, "Max").value]).toEqual(["", ""]);
});

test("the Release Price amounts show their one picked currency, and none otherwise", async () => {
  const page = await openFilterPage('/collection?relPriceMin=1000000&relCurrency=["JPY"]');
  expect(shownMoney(field(await page.openField("Release Price"), "Min"))).toBe("¥10,000");
  await page.user.keyboard("{Escape}{Escape}");
  await page.closed();

  page.goTo("/collection?relPriceMin=1000000");
  await waitFor(() => expect(page.chips()).toEqual(["Release Price: 10,000 or more"]));
  const price = await page.openField("Release Price");
  expect(field(price, "Min").value).toBe("10,000.00");
  await page.user.type(field(price, "Max"), "15000.5{Enter}");

  await waitFor(() =>
    expect(page.filters()).toEqual({ relPriceMin: 1_000_000, relPriceMax: 1_500_050 }),
  );
});

const MIKU = { id: "entry-miku", name: "Hatsune Miku", category: "Characters" } as const;
const GSC = { id: "entry-gsc", name: "Good Smile Company", category: "Companies" } as const;

test("an empty entry search offers the most used entries, and picking one filters by it", async () => {
  const page = await openFilterPage("/collection", {
    entries: [MIKU, GSC],
    mostUsed: [
      { ...MIKU, uses: 12 },
      { ...GSC, uses: 4 },
    ],
  });
  const entries = await page.openField("Entries");
  const mostUsed = await within(entries).findByRole("group", { name: "Most used" });
  expect(optionTexts(mostUsed)).toEqual([
    "Hatsune MikuCharacters12",
    "Good Smile CompanyCompanies4",
  ]);

  await page.user.click(option(mostUsed, /Good Smile/));
  await page.user.click(option(mostUsed, /Hatsune Miku/));
  await page.user.click(option(mostUsed, /Good Smile/));

  await waitFor(() => expect(page.filters()).toEqual({ entries: ["entry-miku"] }));
  expect(page.chips()).toEqual(["Entries: Hatsune Miku"]);
});

test("an entry found by a search keeps its name once picked, and is on top when the editor opens again", async () => {
  const page = await openFilterPage("/collection", {
    entries: [MIKU, GSC],
    mostUsed: [{ ...GSC, uses: 4 }],
  });
  const entries = await page.openField("Entries");
  await page.user.keyboard("miku");
  await page.user.click(await within(entries).findByRole("option", { name: /Hatsune Miku/ }));
  await waitFor(() => expect(page.chips()).toEqual(["Entries: Hatsune Miku"]));
  await page.user.keyboard("{Escape}{Escape}");
  await page.closed();

  const again = await page.openField("Entries");

  await within(again).findByRole("group", { name: "Most used" });
  expect(optionTexts(again)).toEqual(["Hatsune Miku", "Good Smile CompanyCompanies4"]);
  expect(checkedTexts(again)).toEqual(["Hatsune Miku"]);
});

test.each([
  ["whose Collection uses no entries", {}],
  ["whose most used entries did not load", { mostUsed: "fails" }],
] as const)("a user %s is asked to type", async (_name, server) => {
  const page = await openFilterPage("/collection", server);
  const entries = await page.openField("Entries");

  expect(await within(entries).findByText("Type to search for entries")).toBeTruthy();
  expect(within(entries).queryByRole("group", { name: "Most used" })).toBeNull();
});

test("after a reload the Entries filter names the entries it filters by, never their ids", async () => {
  const page = await openFilterPage('/collection?entries=["entry-miku","entry-gone"]', {
    entries: [MIKU],
  });
  const entries = await page.openField("Entries");

  await within(entries).findByText("Hatsune Miku");
  expect(optionTexts(entries)).toEqual(["Hatsune Miku", "Unknown entry"]);
});

test("Enter before the typed entry is searched for leaves the picked entries alone", async () => {
  const named = [
    { id: "miku", name: "Hatsune Miku", category: "Characters" },
    { id: "gsc", name: "Good Smile Company", category: "Companies" },
  ];
  const page = await openFilterPage('/collection?entries=["gsc"]', { entries: named });
  const entries = await page.openField("Entries");
  await within(entries).findByRole("option", { name: /Good Smile/ });

  await page.user.keyboard("miku{Enter}");
  expect(page.filters()).toEqual({ entries: ["gsc"] });

  await within(entries).findByRole("option", { name: /Hatsune Miku/ });
  await page.user.keyboard("{Enter}");
  expect(page.filters()).toEqual({ entries: ["gsc", "miku"] });
});

test("Clear unchecks the entries and keeps their names", async () => {
  const named = [
    { id: "miku", name: "Hatsune Miku", category: "Characters" },
    { id: "gsc", name: "Good Smile Company", category: "Companies" },
  ];
  const page = await openFilterPage('/collection?entries=["miku","gsc"]', { entries: named });
  const entries = await page.openField("Entries");
  await within(entries).findByRole("option", { name: /Hatsune Miku/ });

  await page.user.click(within(entries).getByRole("button", { name: "Clear" }));

  expect(page.filters()).toEqual({});
  expect(optionTexts(entries)).toEqual(["Hatsune Miku", "Good Smile Company"]);
  expect(checkedTexts(entries)).toEqual([]);
});

test("when the names fail to load, an entry is not called unknown", async () => {
  const page = await openFilterPage('/collection?entries=["entry-miku"]', {
    answer: ({ pathname }) =>
      pathname === "/api/search/entries/names"
        ? new Response("Failed to load entry names", { status: 500 })
        : undefined,
  });
  const entries = await page.openField("Entries");

  await within(entries).findByText("Name unavailable");
  expect(optionTexts(entries)).toEqual(["Name unavailable"]);
});
