import { describe, expect, spyOn, test } from "bun:test";
import { act, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { format } from "date-fns";
import type { CollectionItem } from "@myakiba/contracts/collection/types";
import { toast } from "@/components/ui/toast";
import { collectionItem } from "../../test/collection-item";
import { elapse } from "../../test/fake-time";
import {
  COLLECTION,
  currentClient,
  fakeServer,
  ITEM,
  open,
  ORDER,
  press,
  readAgain,
  shows,
  startItemEdits,
  type,
} from "../../test/item-edit";

startItemEdits();

describe("an item cell sends the field it edits and no other", () => {
  test.each([
    [
      COLLECTION,
      "Shop",
      (user: UserEvent) => type(user, "AmiAmi, edit Shop", "Solaris"),
      { shop: "Solaris" },
    ],
    [
      COLLECTION,
      "Price",
      (user: UserEvent) => type(user, "$10.00, edit Price", "12.50"),
      { price: 1250 },
    ],
    [ORDER, "Count", (user: UserEvent) => type(user, "1, edit Count", "2"), { count: 2 }],
    [
      ORDER,
      "Price",
      (user: UserEvent) => type(user, "$10.00, edit Price", "12.50"),
      { price: 1250 },
    ],
  ] as const)("on %s, %s", async (url, _field, edit, body) => {
    const server = fakeServer();
    const user = await open(url);

    await edit(user);

    const sent = await server.write(0);
    expect({ path: sent.path, body: sent.body }).toEqual({
      path: "/api/collection/co-miku",
      body,
    });
    await sent.answer();
  });
});

async function choose(user: UserEvent, field: string, option: string | RegExp) {
  await user.click(screen.getByRole("combobox", { name: field }));
  await user.click(await screen.findByRole("option", { name: option }));
}

async function pickDay(user: UserEvent, trigger: string, day: RegExp) {
  await press(user, trigger);
  await press(user, day);
}
const TODAY = /^Today, /;
const today = () => format(new Date(), "yyyy-MM-dd");

type InPlaceEdit = readonly [
  field: string,
  edit: (user: UserEvent) => Promise<void>,
  body: () => Partial<CollectionItem>,
];

const ITEM_PAGE_EDITS: readonly InPlaceEdit[] = [
  ["Count", (user) => type(user, "1, edit Count", "2"), () => ({ count: 2 })],
  ["Price", (user) => type(user, "$10.00, edit Price", "12.50"), () => ({ price: 1250 })],
  [
    "Condition",
    (user) => choose(user, "Condition", "Pre-Owned"),
    () => ({ condition: "Pre-Owned" }),
  ],
  ["Shop", (user) => type(user, "AmiAmi, edit Shop", "Solaris"), () => ({ shop: "Solaris" })],
  [
    "Shipping Method",
    (user) => choose(user, "Shipping method", "EMS"),
    () => ({ shippingMethod: "EMS" }),
  ],
  ["Release", (user) => choose(user, "Release", /Jun 2026/), () => ({ releaseId: "release-june" })],
  ["status", (user) => choose(user, "Status", "Shipped"), () => ({ status: "Shipped" })],
  [
    "Order Date",
    (user) => pickDay(user, "01/05/2026, edit Order Date", /January 20th, 2026/),
    () => ({ orderDate: "2026-01-20" }),
  ],
  [
    "Shipping Date",
    (user) => pickDay(user, "Add date, edit Shipping Date", TODAY),
    () => ({ shippingDate: today() }),
  ],
  [
    "Collection Date",
    (user) => pickDay(user, "Add date, edit Collection Date", TODAY),
    () => ({ collectionDate: today() }),
  ],
  [
    "Payment Date",
    (user) => pickDay(user, "Add, edit Payment Date", TODAY),
    () => ({ paymentDate: today() }),
  ],
  [
    "Score",
    async (user) => {
      await press(user, "Add, edit Score");
      await press(user, "8 stars");
    },
    () => ({ score: "8.0" }),
  ],
  [
    "Tags",
    async (user) => {
      await press(user, "Edit Tags");
      await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}");
      await press(user, "Remove tag Vocaloid");
      await press(user, "Done");
    },
    () => ({ tags: ["Gift"] }),
  ],
  [
    "Notes",
    async (user) => {
      await press(user, "Add notes, edit Notes");
      await user.keyboard("Box dented{Enter}Refund asked{Control>}{Enter}{/Control}");
    },
    () => ({ notes: "Box dented\nRefund asked" }),
  ],
];

describe("on the Item page", () => {
  test.each(ITEM_PAGE_EDITS)(
    "a %s edit in place writes that field alone, once",
    async (_field, edit, body) => {
      const server = fakeServer();
      const user = await open(ITEM);

      await edit(user);

      const sent = await server.write(0);
      await sent.answer();
      await elapse(50);
      expect(server.writes.map((write) => write.body)).toEqual([body()]);
    },
  );

  test("edits of two fields right after each other both show and both stay", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await type(user, "AmiAmi, edit Shop", "Solaris");
    await type(user, "1, edit Count", "2");
    await server.answer(0);
    await shows("Solaris, edit Shop");
    await shows("2, edit Count");

    await server.answer(1);
    await shows("Solaris, edit Shop");
    await shows("2, edit Count");
    expect(server.item).toMatchObject({ shop: "Solaris", count: 2 });
  });

  test("a status change shows the date the server set", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await choose(user, "Status", "Shipped");
    const sent = await server.write(0);
    server.item.shippingDate = "2026-03-10";
    await sent.answer();

    await shows("03/10/2026, edit Shipping Date");
  });

  test("each of an Item's Collection Items is a group named by its place among them", async () => {
    const server = fakeServer();
    await open(ITEM);
    expect(screen.getByRole("group", { name: "Collection item 1 of 1" })).toBeTruthy();

    server.otherItems.push(collectionItem({ id: "co-miku-2", itemExternalId: 1006, count: 3 }));
    await readAgain();

    const second = await screen.findByRole("group", { name: "Collection item 2 of 2" });
    expect(within(second).getByRole("button", { name: "3, edit Count" })).toBeTruthy();
    const first = screen.getByRole("group", { name: "Collection item 1 of 2" });
    expect(within(first).getByRole("button", { name: "1, edit Count" })).toBeTruthy();
  });

  test("tags the server refuses go back to the saved ones", async () => {
    const server = fakeServer();
    const user = await open(ITEM);
    const tags = () => screen.getAllByRole("link", { name: /^(Vocaloid|Gift)$/ }).map(textOf);

    await press(user, "Edit Tags");
    await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}");
    await press(user, "Done");
    await waitFor(() => expect(tags()).toEqual(["Vocaloid", "Gift"]));
    server.reads.answer = "error";
    await server.answer(0, 409);

    await waitFor(() => expect(tags()).toEqual(["Vocaloid"]));
    await press(user, "Edit Tags");
    expect(await screen.findByRole("button", { name: "Remove tag Gift" })).toBeTruthy();
  });

  test("an open tag editor keeps its draft through a refetch", async () => {
    const server = fakeServer();
    const user = await open(ITEM);

    await press(user, "Edit Tags");
    await user.type(await screen.findByRole("combobox", { name: "Tags" }), "Gift{Enter}Fr");
    server.item.tags = ["Vocaloid", "Preorder"];
    await act(async () => {
      await currentClient().invalidateQueries();
    });

    await waitFor(() => expect(screen.getByText("Preorder")).toBeTruthy());
    expect(screen.getByRole("button", { name: "Remove tag Gift" })).toBeTruthy();
    expect(screen.getByRole<HTMLInputElement>("combobox", { name: "Tags" }).value).toBe("Fr");
  });
});

const textOf = (element: HTMLElement) => element.textContent;

describe.each([COLLECTION, ORDER, ITEM])("the Edit Item sheet on %s", (url) => {
  const openSheet = async (user: UserEvent) => {
    await press(user, /^Edit (collection )?item$/);
    return within(await screen.findByRole("dialog", { name: "Edit Item" }));
  };

  test("sends what the collector changed, not what the page read again meanwhile", async () => {
    const server = fakeServer();
    const user = await open(url);
    const sheet = await openSheet(user);

    Object.assign(server.item, { shop: "Solaris", collectionDate: "2026-03-01", count: 4 });
    await readAgain();
    await user.clear(sheet.getByLabelText("Price"));
    await user.type(sheet.getByLabelText("Price"), "12.50");
    await user.click(sheet.getByRole("button", { name: "Update" }));

    const sent = await server.write(0);
    expect(sent.body).toEqual({ price: 1250 });
    await sent.answer();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.item).toMatchObject({ shop: "Solaris", count: 4, price: 1250 });
  });

  test("closes without a request when nothing changed, a tag added and removed included", async () => {
    const server = fakeServer();
    const user = await open(url);
    const sheet = await openSheet(user);

    await user.type(sheet.getByRole("combobox", { name: "Tags" }), "Gift{Enter}");
    await user.type(sheet.getByRole("combobox", { name: "Tags" }), "{Backspace}");
    await user.click(sheet.getByRole("button", { name: "Update" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(server.writes).toEqual([]);
  });
});

test("an Order's Shop and then an item's Count, saved before the page refreshes, both stay", async () => {
  const server = fakeServer();
  const user = await open(ORDER);

  await type(user, "AmiAmi, edit Shop", "Solaris");
  await type(user, "1, edit Count", "2");

  const count = await server.write(1);
  await server.answer(0);
  await count.answer();
  expect(server.item).toMatchObject({ shop: "Solaris", count: 2 });
});

test("a refetch that fails keeps the Item page and the open sheet's draft on screen", async () => {
  const server = fakeServer();
  const user = await open(ITEM);
  await press(user, "Edit collection item");
  const sheet = within(await screen.findByRole("dialog", { name: "Edit Item" }));
  await user.clear(sheet.getByLabelText("Price"));
  await user.type(sheet.getByLabelText("Price"), "12.50");

  server.reads.answer = "error";
  await act(async () => {
    await currentClient().invalidateQueries();
  });
  await elapse(10);

  expect(screen.getByRole<HTMLInputElement>("textbox", { name: "Price" }).value).toBe("$12.50");
  expect(screen.getByRole("heading", { name: "Hatsune Miku", hidden: true })).toBeTruthy();
});

test("an item edit the server refuses says why", async () => {
  const shown = spyOn(toast, "add");
  const server = fakeServer();
  const user = await open(COLLECTION);

  await type(user, "AmiAmi, edit Shop", "Solaris");
  await server.answer(0, 409);

  const toasts = shown.mock.calls.map(([options]) => options);
  shown.mockRestore();
  expect(toasts).toEqual([
    { type: "error", title: "Failed to update collection item", description: "Answered" },
  ]);
});
