import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  item,
  openAddPage,
  refused,
  seedItems,
  server,
  ITEM_ID,
  OTHER_ID,
  startWithTwoItems,
  draft,
  rowsLoaded,
} from "../../../test/add-app";
import { chooseOption, click, destination, pickDay } from "../../../test/add-controls";
import { stopFakeTime } from "../../../test/fake-time";

beforeEach(() => {
  jest.useFakeTimers();
  startWithTwoItems();
});
afterEach(() => {
  stopFakeTime();
});

test("a new Order's title sits beside its picture in place of a heading, and wraps", async () => {
  draft(ITEM_ID);
  openAddPage("/add?to=order-new");
  await rowsLoaded();

  const order = within(screen.getByRole("region", { name: "New Order" }));
  expect(order.queryByText("Title")).toBeNull();
  expect(order.getByRole("button", { name: /edit Order title$/ })).toBeDefined();
  for (const group of ["Basics", "Dates", "Costs"]) {
    expect(order.getByRole("group", { name: group })).toBeDefined();
    expect(order.queryByText(group)).toBeNull();
  }
});

test("typing on the prefilled Order title replaces it, and a cleared one falls back", async () => {
  draft(ITEM_ID, OTHER_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  const preview = screen.getByRole("button", { name: /edit Order title$/ });
  expect(preview.textContent).toBe("Hatsune Miku + 1 more");

  await user.click(preview);
  await user.keyboard("Spring preorders{Enter}");
  expect(screen.getByRole("button", { name: /edit Order title$/ }).textContent).toBe(
    "Spring preorders",
  );

  await user.click(screen.getByRole("button", { name: /edit Order title$/ }));
  await user.clear(screen.getByRole("textbox", { name: "Order title" }));
  await user.keyboard("{Enter}");
  expect(screen.getByRole("button", { name: /edit Order title$/ }).textContent).toBe(
    "Hatsune Miku + 1 more",
  );
  await click(user, "Create order with 2");
  await screen.findByText("Order created");
  expect(server.commits[0]?.ownership.order?.fields?.title).toBe("Hatsune Miku + 1 more");
});

test("Enter and Escape in the Order title keep focus on it, without reopening it", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  const focusedOnPreview = () =>
    document.activeElement === screen.queryByRole("button", { name: /edit Order title$/ });

  await user.click(screen.getByRole("button", { name: /edit Order title$/ }));
  await user.keyboard("Spring{Enter}");
  await waitFor(() => expect(focusedOnPreview()).toBe(true));
  expect(screen.queryByRole("textbox", { name: "Order title" })).toBeNull();

  await user.click(screen.getByRole("button", { name: /edit Order title$/ }));
  await user.keyboard("Discarded{Escape}");
  await waitFor(() => expect(focusedOnPreview()).toBe(true));
  expect(screen.getByRole("button", { name: /edit Order title$/ }).textContent).toBe("Spring");

  await user.keyboard("{Enter}");
  expect(await screen.findByRole("textbox", { name: "Order title" })).toBeDefined();
});

test("the Order title saves when focus leaves it", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  await user.click(screen.getByRole("button", { name: /edit Order title$/ }));
  await user.keyboard("Spring");
  await click(user, "Create order with 1");
  await waitFor(() => expect(server.commits).toHaveLength(1));
  expect(server.commits[0]?.ownership.order?.fields?.title).toBe("Spring");
});

test("New Order's fees and title reach the commit", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  await user.type(screen.getByRole("textbox", { name: "Taxes" }), "12.50");
  await screen.findByText("Fees $12.50");
  await click(user, "Create order with 1");
  await screen.findByText("Order created");
  await screen.findByText("Hatsune Miku");

  const fields = server.commits[0]?.ownership.order?.fields ?? {};
  expect(fields.taxes).toBe(1250);
  expect(fields.title).toBe("Hatsune Miku");
});

test("a New Order's status, Paid, Shipping Method and dates all reach the commit", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();

  await chooseOption(user, "Status", "Shipped");
  await user.click(screen.getByRole("checkbox", { name: "Paid", checked: false }));
  await chooseOption(user, "Shipping Method", "SAL");
  for (const label of [
    "Order Date",
    "Release Date",
    "Payment Date",
    "Shipping Date",
    "Collection Date",
  ]) {
    await pickDay(user, label);
    expect(screen.getByLabelText<HTMLButtonElement>(label).dataset.empty).toBe("false");
  }

  await click(user, "Create order with 1");
  await screen.findByText(/^Order created/u);

  const fields = server.commits[0]?.ownership.order?.fields ?? {};
  expect(fields.status).toBe("Shipped");
  expect(fields.paid).toBe(true);
  expect(fields.shippingMethod).toBe("SAL");
  for (const field of ["orderDate", "paymentDate", "shippingDate", "collectionDate"]) {
    expect(String(fields[field])).toMatch(/^\d{4}-\d{2}-15$/u);
  }
  expect(fields.releaseDate).toEqual({
    start: expect.stringMatching(/^\d{4}-\d{2}-15$/u),
    precision: "day",
  });
});

test("a New Order can release in a month whose day nobody knows yet", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();

  await user.click(screen.getByRole("button", { name: "Release Date" }));
  await user.selectOptions(await screen.findByRole("combobox", { name: /year/i }), "2028");
  await user.selectOptions(screen.getByRole("combobox", { name: /month/i }), "Mar");
  await user.click(screen.getByRole("button", { name: "Sometime in Mar 2028" }));
  expect(screen.getByRole("button", { name: "Release Date" }).textContent).toBe("Mar 2028");

  await click(user, "Create order with 1");
  await screen.findByText(/^Order created/u);
  expect(server.commits[0]?.ownership.order?.fields?.releaseDate).toEqual({
    start: "2028-03-01",
    precision: "month",
  });
});

test("a blank Release Date reads as the latest of the selected rows' releases", async () => {
  seedItems(
    item("later0000001", {
      title: "Later",
      latestRelease: {
        id: "later",
        date: { start: "2028-03-01", precision: "day" },
        type: null,
        barcode: null,
        price: null,
        priceCurrency: null,
      },
    }),
  );
  draft(ITEM_ID, "later0000001");
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Release Date" }).textContent).toContain(
      "03/01/2028",
    ),
  );
});

test("an Existing Order search picks the Order, shows its picture, and a preset one that is gone asks again", async () => {
  server.orders.set("spring000001", "Spring order");
  server.orderImages.set("spring000001", ["/images/spring.jpg"]);
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order:missing00001");
  await rowsLoaded();

  const picker = await screen.findByRole("combobox", { name: "Order" });
  await waitFor(() => expect(picker.textContent).toContain("Choose an Order"));
  await user.click(picker);
  const option = await screen.findByRole("option", { name: "Spring order" });
  expect(option.querySelector("img")?.getAttribute("src")).toBe("/images/spring.jpg");
  await user.click(option);
  await waitFor(() => expect(picker.textContent).toContain("Spring order"));
  expect(screen.getByRole("combobox", { name: "Order" }).textContent).toContain("Spring order");
  await click(user, "Add 1 to order");
  await waitFor(() => expect(server.commits).toHaveLength(1));
  expect<unknown>(server.commits[0]?.ownership).toEqual({
    kind: "order",
    order: { kind: "existing", orderId: "spring000001" },
  });
});

test("a commit with no Order chosen waits, and a failed Order read says so", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=collection");
  await rowsLoaded();
  await destination(user, "Existing Order");
  expect(screen.getByRole("button", { name: "Choose an Order" }).hasAttribute("disabled")).toBe(
    true,
  );
  await user.click(screen.getByRole("combobox", { name: "Order" }));
  await screen.findByText("No Orders match.");
});

test("New Order's own fields hold to their limits and defaults", async () => {
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order-new");
  await rowsLoaded();
  const shop = screen.getByRole("combobox", { name: "Shop" }) as HTMLInputElement;
  expect(shop.maxLength).toBe(200);
  expect(shop.placeholder).toBe("Enter shop name");
  expect(screen.getByRole("combobox", { name: "Status" }).textContent).toBe("Ordered");
  expect(screen.getByRole("combobox", { name: "Shipping Method" }).textContent).toBe("n/a");
  for (const fee of ["Shipping Fee", "Taxes", "Duties", "Tariffs", "Miscellaneous Fees"]) {
    expect(screen.getByRole("textbox", { name: fee }).getAttribute("placeholder")).toBe("0.00");
  }
  const notes = screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Notes" });
  expect(notes.maxLength).toBe(10_000);
  await user.type(notes, "Bundle");
  await click(user, "Create order with 1");
  await waitFor(() => expect(server.commits).toHaveLength(1));
  const fields = server.commits[0]?.ownership.order?.fields ?? {};
  expect(fields.notes).toBe("Bundle");
  expect(fields.shippingFee).toBe(0);
  expect(fields.miscFees).toBe(0);
});

test("the Order picker reads Loading while a preset's title loads, and says when it cannot search", async () => {
  server.orders.set("spring000001", "Spring order");
  let answer = () => {};
  server.orderGate = new Promise<void>((resolve) => {
    answer = resolve;
  });
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=order:spring000001");
  const picker = await screen.findByRole("combobox", { name: "Order" });
  expect(picker.textContent).toContain("Loading the Order…");
  await act(async () => answer());
  await waitFor(() => expect(picker.textContent).toContain("Spring order"));
  cleanup();

  server.ordersFailure = refused(503, "down");
  draft(ITEM_ID);
  openAddPage("/add?to=order:missing00001");
  const failing = await screen.findByRole("combobox", { name: "Order" });
  await user.click(failing);
  await screen.findByText("Couldn't load your Orders. Try again.");
});

test("Show more Orders pages, and a chosen Order closes the picker", async () => {
  for (let index = 0; index < 21; index += 1) {
    server.orders.set(`order${String(index).padStart(7, "0")}`, `Order ${index}`);
  }
  draft(ITEM_ID);
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  openAddPage("/add?to=collection");
  await rowsLoaded();
  await destination(user, "Existing Order");
  await user.click(screen.getByRole("combobox", { name: "Order" }));

  await screen.findByRole("option", { name: "Order 19" });
  expect(screen.queryByRole("option", { name: "Order 20" })).toBeNull();
  await user.click(screen.getByRole("option", { name: "Show more Orders" }));
  await user.click(await screen.findByRole("option", { name: "Order 20" }));

  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  await waitFor(() =>
    expect(screen.getByRole("combobox", { name: "Order" }).textContent).toContain("Order 20"),
  );
  await screen.findByRole("button", { name: "Add 1 to order" });
});
