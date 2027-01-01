import { afterEach, beforeEach, expect, test } from "bun:test";
import { act, waitFor, within } from "@testing-library/react";
import { elapse, runOnFakeTime } from "../../../test/fake-time";
import { openFilterPage, shopTerm } from "../../../test/filter-page";

runOnFakeTime();

const realWidth = window.innerWidth;
beforeEach(() => {
  window.happyDOM.setInnerWidth(390);
});
afterEach(() => {
  window.happyDOM.setInnerWidth(realWidth);
});

const shops = Array.from({ length: 8 }, (_, index) => shopTerm(`Shop ${index}`, 9 - index));
const vocabulary = { shops };

test("on a phone the menu opens without the keyboard, and its bottom button only closes it", async () => {
  const page = await openFilterPage("/orders", { vocabulary, orderCount: 3 });
  const menu = await page.openMenu();
  const input = within(menu).getByRole("combobox");
  expect(document.activeElement).not.toBe(input);

  await page.user.click(within(menu).getByText("Shop"));
  const shop = await page.popup("Shop");
  expect(document.activeElement).not.toBe(within(shop).getByRole("combobox"));
  await page.user.click(within(shop).getByRole("option", { name: /Shop 0/ }));
  await page.user.click(await within(shop).findByRole("button", { name: "Show 3 orders" }));

  await page.closed();
  expect(page.filters()).toEqual({ shop: ["Shop 0"] });
  expect(document.activeElement).toBe(page.filtersButton());
});

test.each([
  ["/orders", 1, "Show 1 order"],
  ["/orders", 0, "No orders match"],
  ["/collection", 0, "No items match"],
] as const)("on %s with %i results the button reads %s", async (url, orderCount, text) => {
  const page = await openFilterPage(url, { orderCount });
  const menu = await page.openMenu();

  expect(await within(menu).findByRole("button", { name: text })).toBeTruthy();
});

test("on a phone a chip opens the same sheet, and a typed amount filters when its button closes it", async () => {
  const page = await openFilterPage("/orders?totalMin=100");
  await page.user.click(page.editChip("Total: $1.00 or more"));
  const total = await page.popup("Total");

  await page.user.type(within(total).getByLabelText("Max"), "50");
  await page.user.click(within(total).getByRole("button", { name: /^Show/ }));

  await page.closed();
  await waitFor(() => expect(page.filters()).toEqual({ totalMin: 100, totalMax: 5000 }));
});

test("the button names no count while the list loads or after it failed to", async () => {
  const fewer = Promise.withResolvers<Response>();
  const page = await openFilterPage("/orders", {
    vocabulary,
    orderCount: 3,
    answer: ({ pathname, search }) =>
      pathname.startsWith("/api/orders/") && search.includes("Shop") ? fewer.promise : undefined,
  });
  const shop = await page.openField("Shop");
  await within(shop).findByRole("button", { name: "Show 3 orders" });

  await page.user.click(within(shop).getByRole("option", { name: /Shop 0/ }));
  expect(await within(shop).findByRole("button", { name: "Show orders" })).toBeTruthy();

  fewer.resolve(new Response("Internal failure", { status: 503 }));
  await elapse(1000);
  expect(within(shop).getByRole("button", { name: "Show orders" })).toBeTruthy();
});

test("a typed amount stays when the window gets a phone's width while the menu is open", async () => {
  window.happyDOM.setInnerWidth(1024);
  const page = await openFilterPage("/orders");
  const total = await page.openField("Total");
  await page.user.type(within(total).getByLabelText("Min"), "50");

  act(() => {
    window.happyDOM.setInnerWidth(390);
  });

  const resized = await page.popup("Total");
  expect(resized.contains(document.activeElement)).toBe(true);
  await page.user.keyboard("{Enter}");
  expect(page.filters()).toEqual({ totalMin: 5000 });
});
