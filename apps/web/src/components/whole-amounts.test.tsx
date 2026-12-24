import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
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
import { MaskInput } from "@/components/ui/mask-input";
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

function placeCaret(input: HTMLInputElement, at: number) {
  input.setSelectionRange(at, at);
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
    expect(input.inputMode).toBe("numeric");

    await user.clear(input);
    await user.type(input, "12345");
    expect(shown(input)).toBe(typed);
    await user.keyboard("{Enter}");

    await waitFor(() => expect(writes).toEqual([1_234_500]));
  });
}

for (const [currency, rest] of [
  ["JPY", "¥123"],
  ["KRW", "₩123"],
  ["VND", "123 ₫"],
  ["CLP", "$123"],
] as const) {
  test(`deleting the last digit of a ${currency} amount leaves the rest of its digits`, async () => {
    const { user, writes, input } = await openCell(currency, 123_400);
    placeCaret(input, input.value.indexOf("4") + 1);
    await user.keyboard("{Backspace}");
    expect(shown(input)).toBe(rest);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([12_300]));
  });
}

for (const [currency, decimal, typed, ended, split] of [
  ["JPY", ".", "¥1,234.50", "¥1,234.", "¥12.34"],
  ["KRW", ".", "₩1,234.50", "₩1,234.", "₩12.34"],
  ["VND", ",", "1.234,50 ₫", "1.234, ₫", "12,34 ₫"],
  ["CLP", ",", "$1.234,50", "$1.234,", "$12,34"],
  ["USD", ".", "$1,234.50", "$1,234.", "$12.34"],
] as const) {
  test(`a ${currency} amount typed with decimals shows and saves them`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    await user.clear(input);
    await user.keyboard(`1234${decimal}50`);
    expect(shown(input)).toBe(typed);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([123_450]));
  });

  test(`a second decimal separator deletes no digit of a ${currency} amount`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    await user.clear(input);
    await user.keyboard(`1234${decimal}`);
    expect(shown(input)).toBe(ended);
    for (const digit of ["4", "3", "2", "1"]) {
      placeCaret(input, input.value.indexOf(digit));
      await user.keyboard(decimal);
      expect(shown(input)).toBe(ended);
    }
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([123_400]));
  });

  test(`a decimal separator typed inside a ${currency} amount moves its decimals and keeps every digit`, async () => {
    const { user, writes, input } = await openCell(currency, 500_000);
    await user.clear(input);
    await user.keyboard("1234");
    placeCaret(input, input.value.indexOf("3"));
    await user.keyboard(decimal);
    expect(shown(input)).toBe(split);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([1234]));
  });

  test(`new digits can replace the ones before a ${currency} decimal separator`, async () => {
    const { user, writes, input } = await openCell(currency, 123_400);
    await user.clear(input);
    await user.keyboard(`1${decimal}`);
    placeCaret(input, input.value.indexOf("1") + 1);
    await user.keyboard("{Backspace}5{Enter}");
    await waitFor(() => expect(writes).toEqual([500]));

    await user.click(screen.getByRole("button", { name: /edit Price/ }));
    const reopened = screen.getByRole<HTMLInputElement>("textbox", { name: "Price" });
    await user.clear(reopened);
    await user.keyboard(`1234${decimal}`);
    reopened.setSelectionRange(reopened.value.indexOf("1"), reopened.value.indexOf("4") + 1);
    await user.keyboard("{Backspace}700{Enter}");
    await waitFor(() => expect(writes).toEqual([500, 70_000]));
  });
}

for (const [currency, opened] of [
  ["JPY", "¥1,234.25"],
  ["KRW", "₩1,234.25"],
  ["VND", "1.234,25 ₫"],
  ["CLP", "$1.234,25"],
  ["USD", "$1,234.25"],
] as const) {
  test(`a ${currency} cell opens on a stored fraction, and keys it rejects leave it`, async () => {
    const { user, writes, input } = await openCell(currency, 123_425);
    expect(shown(input)).toBe(opened);
    await user.keyboard("x");
    expect(shown(input)).toBe(opened);
    placeCaret(input, input.value.indexOf("2"));
    await user.keyboard("{Backspace}");
    expect(shown(input)).toBe(opened);
    await user.tab();
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(writes).toEqual([]);
  });
}

function ControlledAmount({ opened }: { readonly opened: string }) {
  const [value, setValue] = useState(opened);
  const [currency, setCurrency] = useState<Currency>("JPY");
  return (
    <>
      <MaskInput
        aria-label="Amount"
        mask="currency"
        currency={currency}
        locale={getCurrencyLocale(currency)}
        value={value}
        onValueChange={(_, unmasked) => setValue(unmasked)}
      />
      {["5000", "1234", "50"].map((amount) => (
        <button key={amount} type="button" onClick={() => setValue(amount)}>
          Set {amount}
        </button>
      ))}
      <button type="button" onClick={() => setCurrency("VND")}>
        Use VND
      </button>
    </>
  );
}

function openControlled(opened: string) {
  const user = userEvent.setup();
  render(<ControlledAmount opened={opened} />);
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Amount" });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  return { user, input, press };
}

test("an amount set from outside replaces a typed yen separator", async () => {
  const { user, input, press } = openControlled("1234");
  await user.click(input);
  await user.keyboard(".");
  expect(shown(input)).toBe("¥1,234.");
  press("Set 5000");
  expect(shown(input)).toBe("¥5,000");
  press("Set 1234");
  expect(shown(input)).toBe("¥1,234");
});

test("a fraction set to a whole amount from outside shows the whole amount", async () => {
  const { user, input, press } = openControlled("50.25");
  await user.click(input);
  await user.keyboard("{Backspace}{Backspace}");
  expect(shown(input)).toBe("¥50.");
  press("Set 50");
  expect(shown(input)).toBe("¥50");
});

test("a separator typed in an empty yen field leaves nothing behind in another currency", async () => {
  const { user, input, press } = openControlled("");
  await user.click(input);
  await user.keyboard(".");
  press("Use VND");
  expect(input.value).toBe("");
});

test("a yen cell whose button rounds a stored fraction opens on the exact amount", async () => {
  const { user, writes, input } = await openCell("JPY", 5050);
  expect(shown(input)).toBe("¥50.50");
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
        writes.push({ shippingFee: 5025, ...values });
        return Result.ok();
      }}
    />,
  );
  await user.click(screen.getByRole("button", { name: "₩50" }));
  expect(shown(await screen.findByLabelText("Shipping"))).toBe("₩50.25");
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

test("Edit Item shows a stored yen fraction and saves it when no edit changes it", async () => {
  const user = userEvent.setup();
  const prices: number[] = [];
  render(
    <QueryClientProvider client={new QueryClient()}>
      <CollectionItemForm
        renderTrigger={<Button>Edit</Button>}
        itemData={ITEM}
        callbackFn={async ({ price = ITEM.price }) => {
          prices.push(price);
          return Result.ok();
        }}
        currency="JPY"
      />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Edit" }));
  const price = await screen.findByLabelText<HTMLInputElement>("Price");
  expect(shown(price)).toBe("¥50.25");
  expect(price.placeholder).toBe("0");
  await user.type(price, "x");
  await user.type(screen.getByLabelText("Count"), "2");
  await user.click(screen.getByRole("button", { name: "Update" }));
  await waitFor(() => expect(prices).toEqual([5025]));
});

test("a yen price filter shows a stored fraction and applies it unchanged beside a typed whole amount", async () => {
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
  const min = await screen.findByDisplayValue<HTMLInputElement>(/^[\u00A5\uFFE5]50\.25$/);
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
  expect(input.inputMode).toBe("decimal");
  await user.clear(input);
  await user.type(input, "1234.56");
  expect(shown(input)).toBe("$1,234.56");
  await user.keyboard("{Enter}");
  await waitFor(() => expect(writes).toEqual([123_456]));
});
