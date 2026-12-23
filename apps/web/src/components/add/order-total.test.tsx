import { afterEach, beforeEach, expect, setDefaultTimeout, test } from "bun:test";
import { cleanup, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  item,
  loadExtension,
  openAddPage,
  resetServer,
  seedDraft,
  seedItems,
  server,
} from "../../../test/add-app";

configure({ asyncUtilTimeout: 3000 });
setDefaultTimeout(30_000);

const ITEM_ID = "miku00000001";
const OTHER_ID = "rem000000002";
const CHEAP_RELEASE = "00000000-0000-4000-8000-000000000001";

const release = (id: string, price: number, priceCurrency: string) => ({
  id,
  date: { start: "2027-01-15", precision: "day" as const },
  type: "Standard",
  barcode: null,
  price,
  priceCurrency,
});

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  resetServer();
  loadExtension({});
  seedItems(
    item(ITEM_ID, { title: "Hatsune Miku", latestRelease: release("latest", 10_000, "USD") }),
    item(OTHER_ID, { title: "Rem", latestRelease: release("yen", 2_500_000, "JPY") }),
  );
});
afterEach(cleanup);

const details = (name: "New Order" | "Existing Order") =>
  within(screen.getByRole("region", { name }));
const shows = (name: "New Order" | "Existing Order", text: string) =>
  waitFor(() => expect(details(name).getByText(text)).toBeDefined());

test("a new Order's total is each selected row's price once plus every fee, as it is typed", async () => {
  seedDraft([
    { itemId: ITEM_ID, overrides: { count: 3 }, selected: true },
    { itemId: OTHER_ID, overrides: {}, selected: true },
  ]);
  const user = userEvent.setup();
  openAddPage("/add?to=order-new");
  await screen.findByRole("button", { name: "Create order with 2" });
  // Rem's release is priced in yen, which a dollar account does not save.
  await shows("New Order", "Total $100.00");

  await user.type(screen.getByRole("textbox", { name: "Price for Rem" }), "20");
  await shows("New Order", "Total $120.00");
  for (const [name, amount] of [
    ["Shipping Fee", "1"],
    ["Taxes", "2"],
    ["Duties", "3"],
    ["Tariffs", "4"],
    ["Miscellaneous Fees", "0.50"],
  ] as const) {
    await user.type(screen.getByRole("textbox", { name }), amount);
  }
  await shows("New Order", "Fees $10.50");
  await shows("New Order", "Total $130.50");

  await user.click(screen.getByRole("checkbox", { name: "Select Hatsune Miku" }));
  await shows("New Order", "Total $30.50");
});

test("a blank price takes the chosen release's, and none is shown until that release is read", async () => {
  seedDraft([{ itemId: ITEM_ID, overrides: { releaseId: CHEAP_RELEASE }, selected: true }]);
  let read = () => {};
  server.releasesGate = new Promise<void>((resolve) => {
    read = resolve;
  });
  server.releases.set(ITEM_ID, [{ ...release(CHEAP_RELEASE, 4000, "USD"), itemId: ITEM_ID }]);
  openAddPage("/add?to=order-new");
  await screen.findByRole("button", { name: "Create order with 1" });
  await shows("New Order", "Total —");

  read();
  await shows("New Order", "Total $40.00");
});

test("an amount the page cannot read leaves no total to trust", async () => {
  seedDraft([{ itemId: ITEM_ID, overrides: { price: "1.234" }, selected: true }]);
  openAddPage("/add?to=order-new");
  await screen.findByRole("button", { name: "Create order with 1" });
  await shows("New Order", "Total —");
});

test("an existing Order's total is what it will be with the selected rows", async () => {
  server.orders.set("spring000001", "Spring order");
  server.orderTotals.set("spring000001", 5050);
  seedDraft([{ itemId: ITEM_ID, overrides: { count: 2 }, selected: true }]);
  openAddPage("/add?to=order:spring000001");
  await screen.findByRole("button", { name: "Add 1 to order" });
  await shows("Existing Order", "Total after adding $150.50");
});
