import { afterEach, expect, test } from "bun:test";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Result } from "better-result";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { CollectionItemFormValues } from "@myakiba/contracts/collection/types";
import type { Currency } from "@myakiba/contracts/shared/types";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { PopoverMultiInputCell } from "@/components/cells/popover-multi-input-cell";
import CollectionItemForm from "@/components/collection/collection-item-form";
import FiltersForm from "@/components/collection/filters-form";
import { Button } from "@/components/ui/button";
import { getCurrencyLocale } from "@/lib/locale";

afterEach(cleanup);

/** Intl puts a no-break space beside some symbols, and some ICU builds write a full-width yen sign. */
const shown = (input: HTMLInputElement) =>
  input.value.replaceAll("\u00A0", " ").replaceAll("\uFFE5", "\u00A5");

async function openCell(currency: Currency, value: number) {
  const user = userEvent.setup();
  const writes: number[] = [];
  render(
    <InlineCurrencyCell
      label="Price"
      value={value}
      currency={currency}
      locale={getCurrencyLocale(currency)}
      onSubmit={async (amount) => {
        writes.push(amount);
        return Result.ok();
      }}
    />,
  );
  await user.click(screen.getByRole("button", { name: /edit Price/ }));
  return { user, writes, input: screen.getByRole<HTMLInputElement>("textbox", { name: "Price" }) };
}

for (const [currency, opened, typed] of [
  ["JPY", "¥5,000", "¥12,345"],
  ["KRW", "₩5,000", "₩12,345"],
  ["VND", "5.000 ₫", "12.345 ₫"],
  ["CLP", "$5.000", "$12.345"],
] as const) {
  test(`a ${currency} cell opens on a whole amount and saves the whole amount typed`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    expect(shown(input)).toBe(opened);

    await user.clear(input);
    await user.type(input, "12345");
    expect(shown(input)).toBe(typed);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(writes).toEqual([1_234_500]));
  });
}

test("deleting a digit from a yen amount leaves the rest of its digits", async () => {
  const { user, writes, input } = await openCell("JPY", 123_400);
  await user.type(input, "{Backspace}");
  expect(shown(input)).toBe("¥123");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(writes).toEqual([12_300]));
});

for (const [currency, decimal, held] of [
  ["JPY", ".", "¥1,234."],
  ["KRW", ".", "₩1,234."],
  ["VND", ",", "1.234, ₫"],
  ["CLP", ",", "$1.234,"],
] as const) {
  test(`digits typed after the decimal separator do not join a ${currency} amount`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    await user.clear(input);
    await user.keyboard(`1234${decimal}50`);
    expect(shown(input)).toBe(held);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([123_400]));
  });

  test(`deleting the decimal separator lets a ${currency} amount grow again`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    await user.clear(input);
    await user.keyboard(`1234${decimal}50{Backspace}5{Enter}`);
    await waitFor(() => expect(writes).toEqual([1_234_500]));
  });

  test(`a decimal separator typed inside a ${currency} amount deletes nothing`, async () => {
    const { user, writes, input } = await openCell(currency, 123_425);
    const before = input.value;
    for (const digit of ["2", "3", "4"]) {
      const caret = input.value.indexOf(digit);
      input.setSelectionRange(caret, caret);
      await user.keyboard(decimal);
      expect(input.value).toBe(before);
    }
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(writes).toEqual([]);
  });

  test(`an edit that leaves a ${currency} amount as shown keeps its stored fraction`, async () => {
    const { user, writes, input } = await openCell(currency, 123_425);
    const before = input.value;
    await user.keyboard("x");
    expect(input.value).toBe(before);
    const caret = input.value.indexOf("2");
    input.setSelectionRange(caret, caret);
    await user.keyboard("{Backspace}");
    expect(input.value).toBe(before);
    const end = input.value.indexOf("4") + 1;
    input.setSelectionRange(end, end);
    await user.keyboard(`${decimal}5`);
    await user.tab();
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(writes).toEqual([]);
  });
}

test("a decimal separator typed over a digit of a yen amount removes only that digit", async () => {
  const { user, writes, input } = await openCell("JPY", 123_400);
  const at = input.value.indexOf("3");
  input.setSelectionRange(at, at + 1);
  await user.keyboard(".{Enter}");
  await waitFor(() => expect(writes).toEqual([12_400]));
});

test("a yen amount that starts with the decimal separator takes no digits", async () => {
  const { user, writes, input } = await openCell("JPY", 500_000);
  await user.clear(input);
  await user.keyboard(".50{Enter}");
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  expect(writes).toEqual([]);
});

test("a cell shows a stored fraction rounded, as its button does, and left alone writes nothing", async () => {
  const { user, writes, input } = await openCell("JPY", 5050);
  expect(shown(input)).toBe("¥51");
  await user.keyboard("{Enter}");
  await user.click(screen.getByRole("button", { name: "¥51, edit Price" }));
  await user.tab();
  await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
  expect(writes).toEqual([]);
});

test("a won fee left alone keeps its stored fraction when another fee is saved", async () => {
  const user = userEvent.setup();
  const writes: Record<string, number>[] = [];
  render(
    <PopoverMultiInputCell
      inputs={[
        { title: "Shipping", type: "currency", value: 5025, name: "shippingFee" },
        { title: "Taxes", type: "currency", value: 0, name: "taxes" },
      ]}
      totalAmount={5025}
      currency="KRW"
      locale="ko-KR"
      onSubmit={async (values) => {
        writes.push(values);
        return Result.ok();
      }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "₩50" }));
  expect(shown(await screen.findByLabelText("Shipping"))).toBe("₩50");
  expect(shown(screen.getByLabelText("Taxes"))).toBe("₩0");

  await user.type(screen.getByLabelText("Taxes"), "300");
  await user.click(screen.getByRole("button", { name: "Save" }));

  await waitFor(() => expect(writes).toEqual([{ shippingFee: 5025, taxes: 30_000 }]));
});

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
  price: 5025,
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

test("Edit Item shows a whole yen price and saves the stored one when no edit changes it", async () => {
  const user = userEvent.setup();
  const prices: number[] = [];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={ITEM}
        callbackFn={async ({ price }) => {
          prices.push(price);
          return Result.ok();
        }}
        currency="JPY"
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Edit" }));
  const price = await screen.findByLabelText<HTMLInputElement>("Price");
  expect(shown(price)).toBe("¥50");
  expect(price.placeholder).toBe("0");

  await user.type(price, "x.5");
  expect(shown(price)).toBe("¥50.");
  await user.tab();
  expect(shown(price)).toBe("¥50");
  await user.click(screen.getByRole("button", { name: "Update" }));
  await waitFor(() => expect(prices).toEqual([5025]));
});

test("a yen price filter shows whole amounts and applies the one left alone unchanged", async () => {
  const user = userEvent.setup();
  const applied: CollectionFilters[] = [];
  const client = new QueryClient();
  client.setQueryData(["vocabulary"], { shops: [], tags: [], scales: [] });
  client.setQueryData(["entry-uses"], { entries: [] });
  render(
    <QueryClientProvider client={client}>
      <FiltersForm
        renderTrigger={<Button>Filters</Button>}
        currentFilters={{ paidMin: 5025 }}
        onApplyFilters={(filters) => applied.push(filters)}
        currency="JPY"
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Filters" }));
  const min = await screen.findByDisplayValue<HTMLInputElement>(/^[\u00A5\uFFE5]50$/);
  const max =
    min.parentElement?.parentElement?.querySelector<HTMLInputElement>("[placeholder=Max]");
  if (!max) throw new Error("the Price filter has no Max field");
  await user.type(max, "9000");
  expect(shown(max)).toBe("¥9,000");

  await user.click(screen.getByRole("button", { name: "Apply Filters" }));
  await waitFor(() =>
    expect(applied.map(({ paidMin, paidMax }) => [paidMin, paidMax])).toEqual([[5025, 900_000]]),
  );
});

test("a dollar cell still opens, takes and saves cents", async () => {
  const { user, writes, input } = await openCell("USD", 5025);
  expect(shown(input)).toBe("$50.25");
  await user.clear(input);
  await user.type(input, "1234.56");
  expect(shown(input)).toBe("$1,234.56");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(writes).toEqual([123_456]));
});
