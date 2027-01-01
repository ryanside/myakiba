import { expect, test } from "bun:test";
import { act, screen, waitFor, within } from "@testing-library/react";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import { runOnFakeTime } from "../../../test/fake-time";
import {
  checkedTexts,
  openFilterPage,
  optionTexts,
  shopTerm,
  tagTerm,
} from "../../../test/filter-page";

runOnFakeTime();

const SHOPS = [shopTerm("AmiAmi", 3), shopTerm("Mandarake", 2), shopTerm("Good Smile", 1)];
const vocabulary = { shops: SHOPS };

const highlighted = (inside: HTMLElement) =>
  within(inside).getByRole("option", { selected: true }).textContent;

test.each([
  [
    "/orders",
    [
      ["Shop", "Release Date", "Order Date", "Total"],
      ["Shipping Method", "Shipping Fee", "Payment Date", "Shipping Date", "Collection Date"],
    ],
  ],
  [
    "/collection",
    [
      ["Category", "Entries", "Shop", "Tags", "Scale", "Price"],
      [
        "Release Date",
        "Release Price",
        "Release Price Currency",
        "Condition",
        "Payment Date",
        "Shipping Date",
        "Collection Date",
        "Shipping Method",
      ],
    ],
  ],
])("the Filters menu of %s lists its fields, the common ones first", async (url, groups) => {
  const page = await openFilterPage(url);
  const menu = await page.openMenu();

  const list = within(menu).getByRole("listbox");
  expect(within(list).getAllByRole("group").map(optionTexts)).toEqual(groups);
});

test("a field shows its value, and a picked value filters at once while the menu stays open", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]&undated=true', { vocabulary });
  const menu = await page.openMenu();
  expect(optionTexts(menu)[0]).toBe("ShopAmiAmi");

  await page.user.click(within(menu).getByRole("option", { name: /^Shop/ }));
  const shop = await page.popup("Shop");
  await page.user.click(within(shop).getByRole("option", { name: /Mandarake/ }));

  await waitFor(() =>
    expect(page.filters()).toEqual({ shop: ["AmiAmi", "Mandarake"], undated: true }),
  );
  expect(shop.isConnected).toBe(true);
  expect(checkedTexts(shop)).toEqual(["AmiAmi3", "Mandarake2"]);
});

test("two values picked before the page renders again both stay", async () => {
  const page = await openFilterPage("/orders", { vocabulary });
  const shop = await page.openField("Shop");
  const [first, second] = within(shop).getAllByRole("option");

  act(() => {
    first?.click();
    second?.click();
  });

  await waitFor(() => expect(page.filters()).toEqual({ shop: ["AmiAmi", "Mandarake"] }));
});

test("a value picked beside one typed into the address by hand keeps both", async () => {
  const page = await openFilterPage("/orders?shop=AmiAmi", { vocabulary });
  const shop = await page.openField("Shop");

  await page.user.click(within(shop).getByRole("option", { name: /Mandarake/ }));

  await waitFor(() => expect(page.chips()).toEqual(["Shop: AmiAmi, Mandarake"]));
  expect(page.filters()).toEqual({ shop: ["AmiAmi", "Mandarake"] });
});

test("typing finds values with their field, and Enter toggles one and selects the typed text", async () => {
  const page = await openFilterPage("/orders", { vocabulary });
  const menu = await page.openMenu();
  const input = within(menu).getByRole<HTMLInputElement>("combobox");
  expect(document.activeElement).toBe(input);

  await page.user.keyboard("ami");
  expect(optionTexts(menu)).toEqual(["Shop: AmiAmi3"]);

  await page.user.keyboard("{Enter}");
  await waitFor(() => expect(page.filters()).toEqual({ shop: ["AmiAmi"] }));
  expect(checkedTexts(menu)).toEqual(["Shop: AmiAmi3"]);
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);

  await page.user.keyboard("good{Enter}");
  await waitFor(() => expect(page.filters()).toEqual({ shop: ["AmiAmi", "Good Smile"] }));
});

test("a click on a found value leaves the focus in the search with its text selected", async () => {
  const page = await openFilterPage("/orders", { vocabulary });
  const menu = await page.openMenu();
  const input = within(menu).getByRole<HTMLInputElement>("combobox");
  await page.user.keyboard("ami");

  await page.user.click(within(menu).getByRole("option", { name: /AmiAmi/ }));

  await waitFor(() => expect(page.filters()).toEqual({ shop: ["AmiAmi"] }));
  expect(document.activeElement).toBe(input);
  expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
});

test("typing finds a date range by name and a field by title", async () => {
  const page = await openFilterPage("/orders");
  const menu = await page.openMenu();

  await page.user.keyboard("next month");
  expect(optionTexts(menu)).toEqual(["Release Date: Next month"]);
  await page.user.keyboard("{Enter}");
  await waitFor(() => expect(page.filters()).toEqual({ releaseMonth: "next" }));

  await page.user.keyboard("shipping f{Enter}");
  expect(within(await page.popup("Shipping Fee")).getByLabelText("Min")).toBeTruthy();
});

test.each([
  ["/orders", "unpaid", "Unpaid", { paid: false }],
  ["/orders", "overdue", "Overdue", { overdue: true }],
  ["/orders", "shipped", "Shipped", { status: ["Shipped"] }],
  ["/collection", "figures", "Figures", { category: [...ITEM_CATEGORY_GROUPS.Figures] }],
])("on %s, typing %s presses the %s quick filter", async (url, typed, pill, filters) => {
  const page = await openFilterPage(url);
  await page.openMenu();

  await page.user.keyboard(typed);
  await page.user.keyboard("{Enter}");

  await waitFor(() => expect(page.filters()).toEqual(filters));
  const pressed = screen.getByRole("button", { name: new RegExp(`^${pill}`), hidden: true });
  expect(pressed.getAttribute("aria-pressed")).toBe("true");
  expect(page.chips()).toEqual([]);

  await page.user.keyboard("{Enter}");
  await waitFor(() => expect(page.filters()).toEqual({}));
});

test("a search that finds nothing says so", async () => {
  const page = await openFilterPage("/orders");
  const menu = await page.openMenu();

  await page.user.keyboard("zzz");

  expect(within(menu).queryAllByRole("option")).toEqual([]);
  expect(within(menu).getByText("No filter found")).toBeTruthy();
});

test("the last result on Collection searches the entries for the typed text", async () => {
  const miku = { id: "entry-miku", name: "Hatsune Miku", category: "Characters" } as const;
  const page = await openFilterPage("/collection", {
    vocabulary: { tags: [tagTerm("miku", 2)] },
    entries: [miku],
  });
  const menu = await page.openMenu();

  await page.user.keyboard("miku");
  expect(optionTexts(menu)).toEqual(["Tags: miku2", "Search Entries for “miku”"]);
  await page.user.click(within(menu).getByRole("option", { name: /^Search Entries/ }));

  const entries = await page.popup("Entries");
  expect(within(entries).getByRole<HTMLInputElement>("combobox").value).toBe("miku");
  await page.user.click(await within(entries).findByRole("option", { name: /Hatsune Miku/ }));
  await waitFor(() => expect(page.filters()).toEqual({ entries: ["entry-miku"] }));
  expect(page.chips()).toEqual(["Entries: Hatsune Miku"]);
});

test.each(["{Escape}", "{Backspace}", "the Back button"])(
  "%s goes back to the fields with the field it left highlighted",
  async (key) => {
    const shops = Array.from({ length: 8 }, (_, index) => shopTerm(`Shop ${index}`, 9 - index));
    const page = await openFilterPage("/orders", { vocabulary: { shops } });
    await page.openMenu();
    await page.user.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}{ArrowDown}{Enter}");
    await page.popup("Shipping Method");
    await page.user.keyboard("{Escape}{ArrowUp}{ArrowUp}{ArrowUp}{ArrowUp}{Enter}");
    const shop = await page.popup("Shop");

    if (key.startsWith("{")) await page.user.keyboard(key);
    else await page.user.click(within(shop).getByRole("button", { name: "Back to all filters" }));

    const menu = await page.popup("Filters");
    expect(highlighted(menu)).toBe("Shop");
    expect(document.activeElement).toBe(within(menu).getByRole("combobox"));
  },
);

test("Backspace only deletes while the editor's search has text", async () => {
  const shops = Array.from({ length: 8 }, (_, index) => shopTerm(`Shop ${index}`, 9 - index));
  const page = await openFilterPage("/orders", { vocabulary: { shops } });
  const shop = await page.openField("Shop");
  await page.user.keyboard("7");
  expect(optionTexts(shop)).toEqual(["Shop 72"]);

  await page.user.keyboard("{Backspace}");

  expect(optionTexts(await page.popup("Shop"))).toHaveLength(8);
});

test("Escape on the fields closes the menu, returns the focus to Filters, and it opens on the fields again", async () => {
  const page = await openFilterPage("/orders", { vocabulary });
  await page.openField("Shop");

  await page.user.keyboard("{Escape}{Escape}");
  await page.closed();
  expect(document.activeElement).toBe(page.filtersButton());

  await page.user.keyboard("{Enter}");
  expect(optionTexts(await page.popup("Filters"))[0]).toBe("Shop");
});

test("the menu shows the filters the page has after Clear all and after Back", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]&totalMin=100', { vocabulary });
  await page.user.click(screen.getByRole("button", { name: "Clear all" }));
  await waitFor(() => expect(page.filters()).toEqual({}));
  expect(checkedTexts(await page.openField("Shop"))).toEqual([]);
  await page.user.keyboard("{Escape}{Escape}");
  await page.closed();

  act(() => page.goTo('/orders?shop=["Mandarake"]'));

  await waitFor(() => expect(page.chips()).toEqual(["Shop: Mandarake"]));
  expect(checkedTexts(await page.openField("Shop"))).toEqual(["Mandarake2"]);
});

test("a search says when the saved values did not load, and still finds fields", async () => {
  const page = await openFilterPage("/orders", { vocabulary: "fails" });
  const menu = await page.openMenu();

  await page.user.keyboard("shop");

  expect(await within(menu).findByText("Couldn't load your shops")).toBeTruthy();
  expect(optionTexts(menu)).toEqual(["Shop"]);
  await page.user.keyboard("{Enter}");
  expect(within(await page.popup("Shop")).getByText("Couldn't load your shops")).toBeTruthy();
});
