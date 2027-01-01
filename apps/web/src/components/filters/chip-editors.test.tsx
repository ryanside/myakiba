import { beforeEach, expect, jest, test } from "bun:test";
import { screen, waitFor, within } from "@testing-library/react";
import { ITEM_CATEGORY_GROUPS } from "@myakiba/contracts/shared/constants";
import { runOnFakeTime } from "../../../test/fake-time";
import { checkedTexts, openFilterPage, shopTerm } from "../../../test/filter-page";

runOnFakeTime();
beforeEach(() => {
  jest.setSystemTime(new Date(2026, 2, 15, 12));
});

const vocabulary = { shops: [shopTerm("AmiAmi", 3), shopTerm("Mandarake", 2)] };
const option = (inside: HTMLElement, name: RegExp) => within(inside).getByRole("option", { name });

test("a chip opens the editor of its filter without a way back to the fields, and Escape returns to it", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]&totalMin=100', { vocabulary });

  await page.user.click(page.editChip("Shop: AmiAmi"));
  const shop = await page.popup("Shop");
  expect(checkedTexts(shop)).toEqual(["AmiAmi3"]);
  expect(within(shop).queryByRole("button", { name: "Back to all filters" })).toBeNull();

  await page.user.click(option(shop, /Mandarake/));
  await waitFor(() =>
    expect(page.chips()).toEqual(["Shop: AmiAmi, Mandarake", "Total: $1.00 or more"]),
  );

  await page.user.keyboard("{Escape}");
  await page.closed();
  expect(document.activeElement).toBe(page.editChip("Shop: AmiAmi, Mandarake"));
});

test("a chip whose filter is cleared stays until its editor closes, then the focus goes to Filters", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]', { vocabulary });
  await page.user.click(page.editChip("Shop: AmiAmi"));
  const shop = await page.popup("Shop");

  await page.user.click(within(shop).getByRole("button", { name: "Clear" }));
  await waitFor(() => expect(page.filters()).toEqual({}));
  expect(page.chips()).toEqual(["Shop: Any"]);

  await page.user.click(option(shop, /Mandarake/));
  await waitFor(() => expect(page.chips()).toEqual(["Shop: Mandarake"]));
  await page.user.click(option(shop, /Mandarake/));
  await page.user.keyboard("{Escape}");

  await page.closed();
  await waitFor(() => expect(page.chipRow()).toBeNull());
  expect(document.activeElement).toBe(page.filtersButton());
});

test("a chip stays while its filter is one that a quick filter shows, until its editor closes", async () => {
  const page = await openFilterPage("/orders?releaseMonth=next");
  await page.user.click(page.editChip("Release Date: Next month"));
  const dates = await page.popup("Release Date");

  await page.user.click(option(dates, /This month/));
  await waitFor(() => expect(page.filters()).toEqual({ releaseMonth: "this" }));
  expect(page.chips()).toEqual(["Release Date: This month"]);

  await page.user.keyboard("{Escape}");
  await page.closed();
  await waitFor(() => expect(page.chipRow()).toBeNull());
});

test("a range that equals a named one reads as that name", async () => {
  const page = await openFilterPage("/collection?payDateStart=2026-02-01&payDateEnd=2026-02-28");

  await page.user.click(page.editChip("Payment Date: Last month"));

  expect(checkedTexts(await page.popup("Payment Date"))).toEqual(["Last month"]);
});

test("the Category chip edits every category and its × keeps the pressed quick filter's", async () => {
  const figures = [...ITEM_CATEGORY_GROUPS.Figures];
  const [other] = ITEM_CATEGORY_GROUPS.Goods;
  const page = await openFilterPage(`/collection?category=${JSON.stringify([...figures, other])}`);

  await page.user.click(page.editChip(`Category: ${other}`));
  expect(checkedTexts(await page.popup("Category"))).toEqual(
    expect.arrayContaining([...figures, other]),
  );
  await page.user.keyboard("{Escape}");
  await page.closed();
  await page.user.click(page.removeChip(`Category: ${other}`));

  await waitFor(() => expect(page.filters()).toEqual({ category: figures }));
});

test("a filter that the menu lacks keeps a chip that only removes it", async () => {
  const page = await openFilterPage('/collection?ids=["c-1","c-2"]&shop=["AmiAmi"]');
  const row = page.chipRow();
  if (!row) throw new Error("the page shows no chips");

  expect(within(row).getAllByRole("button", { name: /Just added/ })).toHaveLength(1);
  await page.user.click(page.removeChip("Just added: 2 items"));

  await waitFor(() => expect(page.filters()).toEqual({ shop: ["AmiAmi"] }));
});

test("removing a chip while its editor is open closes the editor and moves the focus to the next chip", async () => {
  const page = await openFilterPage('/orders?shop=["AmiAmi"]&totalMin=100', { vocabulary });
  await page.user.click(page.editChip("Shop: AmiAmi"));
  await page.popup("Shop");

  await page.user.click(
    screen.getByRole("button", { name: "Remove filter Shop: AmiAmi", hidden: true }),
  );

  await page.closed();
  await waitFor(() => expect(page.chips()).toEqual(["Total: $1.00 or more"]));
  expect(document.activeElement).toBe(page.removeChip("Total: $1.00 or more"));
});
