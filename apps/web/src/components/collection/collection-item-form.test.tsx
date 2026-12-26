import { afterEach, expect, test } from "bun:test";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { Result } from "better-result";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { Button } from "@/components/ui/button";
import { MAX_TAGS } from "@/components/vocabulary-fields";
import type { Saving } from "@/data/client";
import type { CollectionItemChange } from "@/queries/collection";
import { WriteFailed } from "@/lib/errors/write-failed";
import CollectionItemForm from "./collection-item-form";

afterEach(cleanup);

const ITEM: CollectionItemFormValues = {
  id: "co-miku",
  orderId: null,
  itemId: "it-miku",
  itemExternalId: 1006,
  itemTitle: "Hatsune Miku 1/7",
  itemImage: null,
  status: "Owned",
  count: 1,
  score: "0",
  price: 1000,
  shop: "AmiAmi",
  condition: "New",
  orderDate: null,
  paymentDate: null,
  shippingDate: null,
  collectionDate: null,
  shippingMethod: "n/a",
  tags: [],
  notes: "",
  releaseId: null,
  releaseDate: null,
  releasePrice: null,
  releaseType: null,
  releaseCurrency: null,
  releaseBarcode: null,
};

const setCount = (value: string) =>
  fireEvent.change(screen.getByLabelText("Count"), { target: { value } });

async function submitEdit(callbackFn: () => Saving, price = "12.50") {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={ITEM}
        callbackFn={callbackFn}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  act(() => screen.getByRole("button", { name: "Edit" }).click());
  await screen.findByText("Edit Item");
  fireEvent.change(screen.getByLabelText("Price"), { target: { value: price } });
  act(() => screen.getByRole("button", { name: "Update" }).click());
}

test("an edit the server refuses keeps the sheet open for another try", async () => {
  let writes = 0;
  await submitEdit(async () => {
    writes++;
    const cause = new Error("Failed to update collection item");
    return Result.err(new WriteFailed({ cause, message: cause.message }));
  });

  await waitFor(() => expect(writes).toBe(1));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "Update" })).toMatchObject({ disabled: false }),
  );
  expect(screen.getByText("Edit Item")).toBeTruthy();
});

test("an edit that saves closes the sheet", async () => {
  await submitEdit(async () => Result.ok());

  await waitFor(() => expect(screen.queryByText("Edit Item")).toBeNull());
});

test("a price too large to save shows a field error and saves nothing", async () => {
  let writes = 0;
  await submitEdit(async () => {
    writes++;
    return Result.ok();
  }, "90071992547409.92");

  expect(await screen.findByText("Enter an amount like 1,234")).toBeTruthy();
  expect(screen.getByLabelText("Price").getAttribute("aria-invalid")).toBe("true");
  expect(screen.getByText("Edit Item")).toBeTruthy();
  expect(writes).toBe(0);
});

test("a typed tag saves exactly as typed, and a picked tag saves in its saved spelling", async () => {
  const saves: CollectionItemChange[] = [];
  const client = new QueryClient();
  client.setQueryData(["vocabulary"], {
    shops: [],
    tags: [{ value: "Favorite", uses: 3, ownedUses: 3, lastUsedAt: "2026-01-01T00:00:00.000Z" }],
    scales: [],
  });
  render(
    <QueryClientProvider client={client}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={ITEM}
        callbackFn={async (values) => {
          saves.push(values);
          return Result.ok();
        }}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit" }));
  const tags = await screen.findByRole("combobox", { name: "Tags" });

  await user.type(tags, "favorite{Enter}fav");
  await user.click(await screen.findByRole("option", { name: "Favorite" }));
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.tags).toEqual(["favorite", "Favorite"]);
});

test("the sheet takes as many tags, and as long, as the server does for a saved item", async () => {
  const saves: CollectionItemChange[] = [];
  const tags = Array.from({ length: MAX_TAGS }, (_, index) => `tag ${index}`);
  const longTag = "a".repeat(WRITE_LIMITS.tag);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={{ ...ITEM, tags }}
        callbackFn={async (values) => {
          saves.push(values);
          return Result.ok();
        }}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  const user = userEvent.setup({ delay: null });
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await user.click(await screen.findByRole("combobox", { name: "Tags" }));
  await user.paste(longTag);
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(saves).toEqual([{ id: ITEM.id, tags: [...tags, longTag] }]));
});

test("the sheet has no Paid field, and an update sends no paid", async () => {
  const saves: CollectionItemChange[] = [];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={ITEM}
        callbackFn={async (values) => {
          saves.push(values);
          return Result.ok();
        }}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByRole("button", { name: "Payment Date" });
  expect(screen.queryByRole("checkbox", { name: "Paid" }) === null).toBe(true);

  setCount("2");
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(saves).toHaveLength(1));
  expect(Object.keys(saves[0] ?? {}).includes("paid")).toBe(false);
});

async function openEdit(
  price: number,
  saves: CollectionItemChange[],
  { score, count }: Pick<CollectionItemFormValues, "score" | "count"> = ITEM,
) {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={{ ...ITEM, price, score, count }}
        callbackFn={async (values) => {
          saves.push(values);
          return Result.ok();
        }}
        currency="USD"
      />
    </QueryClientProvider>,
  );
  const user = userEvent.setup();
  await user.click(screen.getByRole("button", { name: "Edit" }));
  await screen.findByText("Edit Item");
  return user;
}

test("an item with no price opens with an empty Price and saves no price untouched", async () => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(0, saves);
  expect(screen.getByLabelText<HTMLInputElement>("Price").value).toBe("");

  setCount("2");
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves).toEqual([{ id: ITEM.id, count: 2 }]);
});

test("clearing a price saves no price", async () => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(1000, saves);
  expect(screen.getByLabelText<HTMLInputElement>("Price").value).toBe("$10.00");

  await user.clear(screen.getByLabelText("Price"));
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(saves).toHaveLength(1));
  expect(saves[0]?.price).toBe(0);
});

test.each([
  ["typed again saves the new number", "5", "5", [{ id: ITEM.id, count: 5 }]],
  ["left empty saves 1", "", "", [{ id: ITEM.id, count: 1 }]],
  ["typed as 0 saves 1", "0", "0", [{ id: ITEM.id, count: 1 }]],
  ["typed as 05 saves 5", "05", "5", [{ id: ITEM.id, count: 5 }]],
  ["typed back saves nothing", "3", "3", []],
])("a Count that is emptied and %s", async (_case, typed, shown, sent) => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(1000, saves, { ...ITEM, count: 3 });
  const count = screen.getByLabelText<HTMLInputElement>("Count");

  await user.click(count);
  await user.keyboard(`{End}{Backspace}${typed}`);
  expect(count.value).toBe(shown);
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(screen.queryByText("Edit Item") === null).toBe(true));
  expect(saves).toEqual(sent);
});

test.each([
  ["-5", 5],
  ["1.5", 15],
])("%s typed over a selected Count saves %p", async (typed, kept) => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(1000, saves, { ...ITEM, count: 3 });
  const count = screen.getByLabelText<HTMLInputElement>("Count");

  await user.tripleClick(count);
  await user.keyboard(typed);
  expect(count.value).toBe(String(kept));
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(screen.queryByText("Edit Item") === null).toBe(true));
  expect(saves).toEqual([{ id: ITEM.id, count: kept }]);
});

// user-event itself keeps such a character out of a number field, so this reads the key press.
test.each([
  [" ", false],
  ["é", false],
  ["−", false],
  ["７", true],
])("a press of %j in Count goes through: %p", async (key, goesThrough) => {
  await openEdit(1000, [], { ...ITEM, count: 3 });
  const press = { key, keyCode: key.codePointAt(0) };

  expect(fireEvent.keyPress(screen.getByLabelText("Count"), press)).toBe(goesThrough);
});

test("Enter saves a Count that shows 0 as 1", async () => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(1000, saves, { ...ITEM, count: 3 });

  await user.click(screen.getByLabelText("Count"));
  await user.keyboard("{End}{Backspace}0{Enter}");

  await waitFor(() => expect(screen.queryByText("Edit Item") === null).toBe(true));
  expect(saves).toEqual([{ id: ITEM.id, count: 1 }]);
});

test("a click on the star an item already has saves nothing", async () => {
  const saves: CollectionItemChange[] = [];
  const user = await openEdit(1000, saves, { ...ITEM, score: "8.0" });

  await user.click(screen.getByRole("button", { name: "8 stars" }));
  await user.click(screen.getByRole("button", { name: "Update" }));

  await waitFor(() => expect(screen.queryByText("Edit Item") === null).toBe(true));
  expect(saves).toEqual([]);
});

test("Notes takes no more than the server saves, so a long paste cannot fail the whole edit", async () => {
  const user = await openEdit(1000, []);
  await user.click(screen.getByRole("button", { name: "Notes" }));
  const notes = await screen.findByPlaceholderText<HTMLTextAreaElement>("Add any notes...");
  expect(notes.maxLength).toBe(WRITE_LIMITS.notes);
});

test("the Score stars are named by the Score label", async () => {
  await submitEdit(() => new Promise(() => {}));

  expect(screen.getByRole("group", { name: "Score" })).toBeTruthy();
});
