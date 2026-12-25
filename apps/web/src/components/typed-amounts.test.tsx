import { afterEach, expect, test } from "bun:test";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useForm } from "@tanstack/react-form";
import { Result } from "better-result";
import { CURRENCIES } from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { currencyFractionDigits } from "@myakiba/utils/currency";
import { InlineCurrencyCell } from "@/components/cells/inline-currency-cell";
import { MoneyField } from "@/components/money-field";
import { formSubmitHandler } from "@/lib/form-submit";
import { getCurrencyLocale } from "@/lib/locale";
import { acceptedMoneyToMinorUnits } from "@/lib/money-input";

afterEach(cleanup);

/** ICU builds differ: no-break spaces, a full-width yen sign, and a curly apostrophe in Swiss francs. */
const plain = (text: string) =>
  text
    .replaceAll(/[\u00A0\u202F]/g, " ")
    .replaceAll("\uFFE5", "\u00A5")
    .replaceAll("\u2019", "'");
const shown = (input: HTMLInputElement) => plain(input.value);

/** An open Price cell that holds 50, or nothing when `value` is 0. */
async function openCell(currency: Currency, value = 5000) {
  const user = userEvent.setup();
  const writes: number[] = [];
  render(
    <InlineCurrencyCell
      label="Price"
      value={value}
      zeroAsEmpty
      currency={currency}
      locale={getCurrencyLocale(currency)}
      onSubmit={async (amount) => {
        writes.push(amount);
        return Result.ok();
      }}
    />,
  );
  await user.click(screen.getByRole("button", { name: /edit Price/ }));
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Price" });
  const saves = async (amount: number) => {
    await user.keyboard("{Enter}");
    await waitFor(() => expect(writes).toEqual([amount]));
  };
  return { user, writes, input, saves };
}

function PriceForm({
  currency,
  opened,
  onSave,
}: {
  readonly currency: Currency;
  readonly opened: string;
  readonly onSave: (minorUnits: number) => void;
}) {
  const form = useForm({
    defaultValues: { price: opened },
    onSubmit: ({ value }) => onSave(acceptedMoneyToMinorUnits(value.price)),
  });
  return (
    <form onSubmit={formSubmitHandler(form)}>
      <MoneyField form={form} name="price" label="Price" currency={currency} />
      {["12.50", "5000"].map((amount) => (
        <button key={amount} type="button" onClick={() => form.setFieldValue("price", amount)}>
          Set {amount}
        </button>
      ))}
      <button type="submit">Save</button>
    </form>
  );
}

/** A Price field in a form, whose `saved` submits the form and answers what it saves. */
function openForm(currency: Currency, opened = "") {
  const user = userEvent.setup();
  const saves: number[] = [];
  const form = (inCurrency: Currency) => (
    <PriceForm
      currency={inCurrency}
      opened={opened}
      onSave={(minorUnits) => saves.push(minorUnits)}
    />
  );
  const { rerender } = render(form(currency));
  const input = screen.getByRole<HTMLInputElement>("textbox", { name: "Price" });
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  const saved = async () => {
    const before = saves.length;
    press("Save");
    await waitFor(() => expect(saves).toHaveLength(before + 1), { interval: 1 });
    return saves.at(-1);
  };
  return { user, input, press, saved, useCurrency: (next: Currency) => rerender(form(next)) };
}

function caretAfter(input: HTMLInputElement, text: string) {
  const at = input.value.indexOf(text) + text.length;
  input.setSelectionRange(at, at);
}

const ownDecimal = (currency: Currency) =>
  new Intl.NumberFormat(getCurrencyLocale(currency), {
    style: "currency",
    currency,
    minimumFractionDigits: 1,
  })
    .formatToParts(1.5)
    .find(({ type }) => type === "decimal")?.value ?? ".";

for (const [currency, keys, text, amount] of [
  ["USD", "1234.56", "$1,234.56", 123_456],
  ["USD", "1234{Backspace}", "$123", 12_300],
  ["USD", "12345{Backspace}{Backspace}", "$123", 12_300],
  ["USD", "12.999", "$12.99", 1299],
  ["USD", "12.507", "$12.50", 1250],
  ["USD", "1,234", "$1,234", 123_400],
  ["USD", "1,234,567.89", "$1,234,567.89", 123_456_789],
  ["USD", "12,50", "$12.50", 1250],
  ["USD", "1,234,50", "$1,234.50", 123_450],
  ["USD", "0,999", "$0.99", 99],
  ["USD", ".50", "$0.50", 50],
  ["GBP", "12345", "£12,345", 1_234_500],
  ["GBP", "1234{Backspace}", "£123", 12_300],
  ["INR", "1,23,456.50", "₹1,23,456.50", 12_345_650],
  ["EUR", "1234,56", "1.234,56 €", 123_456],
  ["EUR", "12345", "12.345 €", 1_234_500],
  ["EUR", "123456", "123.456 €", 12_345_600],
  ["EUR", "1234{Backspace}", "123 €", 12_300],
  ["EUR", "12.5", "12,5 €", 1250],
  ["EUR", "12.50", "12,50 €", 1250],
  ["EUR", "1.234", "1.234 €", 123_400],
  ["EUR", "1.234.567,89", "1.234.567,89 €", 123_456_789],
  ["EUR", "12,999", "12.999 €", 1_299_900],
  ["EUR", "0,999", "0,99 €", 99],
  ["EUR", "1,234.50", "1.234,50 €", 123_450],
  ["EUR", "1,234,567.89", "1.234.567,89 €", 123_456_789],
  ["ZAR", "1,234.50", "R 1 234,50", 123_450],
  ["DKK", "12", "12 kr.", 1200],
  ["DKK", "12,", "12, kr.", 1200],
  ["DKK", "12,50", "12,50 kr.", 1250],
  ["DKK", "12.50", "12,50 kr.", 1250],
  ["DKK", "1234,56", "1.234,56 kr.", 123_456],
  ["SEK", "99.99", "99,99 kr", 9999],
  ["SEK", "1234,56", "1 234,56 kr", 123_456],
  ["PLN", "1234.56", "1234,56 zł", 123_456],
  ["PLN", "12345{Backspace}", "1234 zł", 123_400],
  ["CHF", "1234.56", "CHF 1'234.56", 123_456],
  ["CHF", "12,50", "CHF 12.50", 1250],
  ["BRL", "12345", "R$ 12.345", 1_234_500],
  ["BRL", "12.5", "R$ 12,5", 1250],
  ["TRY", "123456", "₺123.456", 12_345_600],
  ["JPY", "1,234", "¥1,234", 123_400],
  ["JPY", "12,5", "¥125", 12_500],
  ["JPY", "12.999", "¥12,999", 1_299_900],
  ["JPY", "0.999", "¥0.99", 99],
  ["JPY", "1,234.50", "¥1,234.50", 123_450],
  ["VND", "12.5", "125 ₫", 12_500],
] as const) {
  test(`a ${currency} cell typed ${keys} shows ${text} and saves it`, async () => {
    const { user, input, saves } = await openCell(currency);
    await user.clear(input);
    await user.keyboard(keys);
    expect(shown(input)).toBe(text);
    await saves(amount);
  });
}

for (const [currency, pasted, text, amount] of [
  ["USD", "75.25", "$75.25", 7525],
  ["USD", "$1,234.50", "$1,234.50", 123_450],
  ["USD", "1.234,50", "$1,234.50", 123_450],
  ["USD", "1,234", "$1,234", 123_400],
  ["USD", "12,5", "$12.5", 1250],
  ["USD", "1.234.567", "$1,234,567", 123_456_700],
  ["USD", "1.234", "$1,234", 123_400],
  ["USD", "0.999", "$0.99", 99],
  ["USD", "12.9999", "$12.99", 1299],
  ["USD", "Rs.500", "$500", 50_000],
  ["USD", "12.50 - 15.00", "$12.50", 1250],
  ["EUR", "75,25 €", "75,25 €", 7525],
  ["EUR", "75.25", "75,25 €", 7525],
  ["EUR", "1.234", "1.234 €", 123_400],
  ["EUR", "1,234", "1.234 €", 123_400],
  ["EUR", "0.999", "0,99 €", 99],
  ["EUR", "€1,234.50", "1.234,50 €", 123_450],
  ["DKK", "1.234,50 kr.", "1.234,50 kr.", 123_450],
  ["DKK", "kr.12,50", "12,50 kr.", 1250],
  ["SEK", "1\u00A0234,50 kr", "1 234,50 kr", 123_450],
  ["SEK", "10 000", "10 000 kr", 1_000_000],
  ["CHF", "1’234.50", "CHF 1'234.50", 123_450],
  ["PLN", "12 345,67 zł", "12 345,67 zł", 1_234_567],
  ["BRL", "R$ 1.234,56", "R$ 1.234,56", 123_456],
  ["JPY", "￥12,345", "¥12,345", 1_234_500],
  ["JPY", "１２３４", "¥1,234", 123_400],
  ["JPY", "1,234.50", "¥1,234.50", 123_450],
  ["JPY", "1.234,50", "¥1,234.50", 123_450],
  ["VND", "50.000 ₫", "50.000 ₫", 5_000_000],
  ["VND", "50,000.00", "50.000,00 ₫", 5_000_000],
] as const) {
  test(`${pasted} pasted over a ${currency} amount shows ${text} and is saved`, async () => {
    const { user, input, saves } = await openCell(currency);
    input.select();
    await user.paste(pasted);
    expect(shown(input)).toBe(text);
    await saves(amount);
  });
}

for (const [currency, opened, keep, pasted, text, amount] of [
  ["USD", "1234.50", "$1", "9", "$19,234.50", 1_923_450],
  ["EUR", "1234.50", "1", "9", "19.234,50 €", 1_923_450],
  ["USD", "12", "$12", ".50", "$12.50", 1250],
  ["EUR", "12", "12", ".50", "12,50 €", 1250],
  ["JPY", "1234", "¥1", "00", "¥100,234", 10_023_400],
] as const) {
  test(`${pasted} pasted after ${keep} in a ${currency} form field is saved and leaves the caret behind it`, async () => {
    const { user, input, saved } = openForm(currency, opened);
    await user.click(input);
    caretAfter(input, currency === "JPY" ? "1" : keep);
    await user.paste(pasted);
    expect(shown(input)).toBe(text);
    expect(await saved()).toBe(amount);
    await user.keyboard("{Backspace}");
    for (let left = pasted.length - 1; left > 0; left -= 1) await user.keyboard("{Backspace}");
    expect(await saved()).toBe(acceptedMoneyToMinorUnits(opened));
  });
}

test("a paste over part of a selection replaces only that part", async () => {
  const { user, input, saved } = openForm("USD", "1234.50");
  await user.click(input);
  input.setSelectionRange(input.value.indexOf("2"), input.value.indexOf("."));
  await user.paste("99");
  expect(shown(input)).toBe("$199.50");
  expect(await saved()).toBe(19_950);
});

for (const [currency, minorUnits, gone, left, text, amount] of [
  ["USD", 123_400, "$234.00", 23_400, "$5,234.00", 523_400],
  ["EUR", 123_450, "234,50 €", 23_450, "5.234,50 €", 523_450],
  ["DKK", 123_450, "234,50 kr.", 23_450, "5.234,50 kr.", 523_450],
  ["SEK", 123_450, "234,50 kr", 23_450, "5 234,50 kr", 523_450],
  ["CHF", 123_450, "CHF 234.50", 23_450, "CHF 5'234.50", 523_450],
  ["PLN", 123_450, "234,50 zł", 23_450, "5234,50 zł", 523_450],
  ["BRL", 123_450, "R$ 234,50", 23_450, "R$ 5.234,50", 523_450],
  ["JPY", 100_000, "¥000", 0, "¥5,000", 500_000],
] as const) {
  for (const key of ["Backspace", "Delete"] as const) {
    test(`a digit typed after ${key} takes off the first one of a ${currency} amount replaces it`, async () => {
      const { user, input, saves } = await openCell(currency, minorUnits);
      const first = input.value.indexOf("1");
      const at = key === "Backspace" ? first + 1 : first;
      input.setSelectionRange(at, at);
      await user.keyboard(`{${key}}`);
      expect(shown(input)).toBe(gone);
      await user.keyboard("5");
      expect(shown(input)).toBe(text);
      await saves(amount);
    });
  }

  test(`the first digit taken off a ${currency} amount saves what is left`, async () => {
    const { user, input, saves } = await openCell(currency, minorUnits);
    caretAfter(input, "1");
    await user.keyboard("{Backspace}");
    expect(shown(input)).toBe(gone);
    await saves(left);
  });
}

test("a digit typed inside the decimals pushes out the last one", async () => {
  const { user, input, saves } = await openCell("USD", 1250);
  caretAfter(input, ".");
  await user.keyboard("7");
  expect(shown(input)).toBe("$12.75");
  await saves(1275);
});

test("Backspace beside a group separator or in the currency symbol deletes no digit", async () => {
  const { user, input, saved } = openForm("DKK", "1234.50");
  await user.click(input);
  caretAfter(input, ".");
  await user.keyboard("{Backspace}");
  expect(shown(input)).toBe("1.234,50 kr.");
  input.setSelectionRange(input.value.length, input.value.length);
  await user.keyboard("{Backspace}");
  expect(shown(input)).toBe("1.234,50 kr.");
  expect(await saved()).toBe(123_450);
});

for (const [name, interrupt] of [
  ["the field loses focus", ({ input }) => fireEvent.blur(input)],
  [
    "another amount is set from outside and set back",
    ({ press }) => {
      press("Set 5000");
      press("Set 12.50");
    },
  ],
  ["the currency changes", ({ useCurrency }) => useCurrency("CAD")],
] as const satisfies readonly (readonly [string, (form: ReturnType<typeof openForm>) => void])[]) {
  test(`a digit typed after 12,50 no longer makes thousands once ${name}`, async () => {
    const form = openForm("USD");
    await form.user.click(form.input);
    await form.user.keyboard("12,50");
    expect(shown(form.input)).toBe("$12.50");
    interrupt(form);
    form.input.setSelectionRange(form.input.value.length, form.input.value.length);
    fireEvent.input(form.input, { target: { value: `${form.input.value}0` } });
    expect(shown(form.input)).toBe("$12.50");
    expect(await form.saved()).toBe(1250);
  });
}

/** What a browser does while an input method composes: it writes each step into the field itself. */
function compose(input: HTMLInputElement, steps: readonly string[]) {
  const start = input.selectionStart ?? 0;
  const before = input.value.slice(0, start);
  const after = input.value.slice(input.selectionEnd ?? start);
  fireEvent.compositionStart(input);
  for (const step of steps) {
    fireEvent.input(input, { target: { value: before + step + after } });
    expect(input.value).toBe(before + step + after);
    input.setSelectionRange(start + step.length, start + step.length);
  }
  fireEvent.compositionEnd(input);
}

for (const [currency, opened, steps, text, amount] of [
  ["JPY", "", ["5", "50"], "¥50", 5000],
  ["JPY", "", ["１", "１２", "１２３", "１２３４"], "¥1,234", 123_400],
  ["USD", "", ["１", "１２", "１２。", "１２。５"], "$12.5", 1250],
  ["EUR", "1234.00", ["9", "98"], "981.234,00 €", 98_123_400],
] as const) {
  test(`${steps.at(-1)} composed with an input method in a ${currency} field is kept`, async () => {
    const { user, input, saved } = openForm(currency, opened);
    await user.click(input);
    input.setSelectionRange(0, 0);
    compose(input, steps);
    expect(shown(input)).toBe(text);
    expect(await saved()).toBe(amount);
  });
}

test("an amount set from outside while an input method composes wins", async () => {
  const { user, input, press, saved } = openForm("USD", "12");
  await user.click(input);
  fireEvent.compositionStart(input);
  fireEvent.input(input, { target: { value: "$123" } });
  press("Set 5000");
  fireEvent.compositionEnd(input);
  expect(shown(input)).toBe("$5,000");
  expect(await saved()).toBe(500_000);
});

const GROUPED = [
  ["50,000", 5_000_000],
  ["50.000", 5_000_000],
  ["1,250,000", 125_000_000],
  ["1.250.000", 125_000_000],
] as const;
/** What the amounts grouped with a dot save where a dot starts the decimals for sure. */
const CUT_TO_CENTS = new Map<string, number>([
  ["50.000", 5000],
  ["1.250.000", 125],
]);

test.each([...CURRENCIES])(
  "%s saves a grouped amount pasted with either separator",
  async (currency) => {
    const { user, input, saved } = openForm(currency);
    await user.click(input);
    const amounts: unknown[] = [];
    for (const [text] of GROUPED) {
      input.select();
      await user.paste(text);
      amounts.push([text, await saved()]);
    }
    expect(amounts).toEqual(GROUPED.map(([text, amount]) => [text, amount]));
  },
);

test.each([...CURRENCIES])(
  "%s saves a grouped amount typed with either separator",
  async (currency) => {
    const isDotCertain = ownDecimal(currency) === "." && currencyFractionDigits(currency) > 0;
    const { user, input, saved } = openForm(currency);
    await user.click(input);
    const amounts: unknown[] = [];
    for (const [text] of GROUPED) {
      await user.clear(input);
      await user.keyboard(text);
      amounts.push([text, await saved()]);
    }
    expect(amounts).toEqual(
      GROUPED.map(([text, amount]) => [
        text,
        (isDotCertain ? CUT_TO_CENTS.get(text) : undefined) ?? amount,
      ]),
    );
  },
);

for (const [how, replace] of [
  ["typed", (user, digits) => user.keyboard(digits)],
  ["pasted", (user, digits) => user.paste(digits)],
] as const satisfies readonly (readonly [
  string,
  (user: ReturnType<typeof userEvent.setup>, digits: string) => Promise<void>,
])[]) {
  test(`a digit typed after 75 is ${how} over the decimals of 12,50 dollars is ignored`, async () => {
    const { user, input, saves } = await openCell("USD");
    await user.clear(input);
    await user.keyboard("12,50");
    input.setSelectionRange(input.value.indexOf("5"), input.value.length);
    await replace(user, "7");
    await user.keyboard("59");
    expect(shown(input)).toBe("$12.75");
    await saves(1275);
  });
}

test("digits pasted behind 12,50 dollars are ignored", async () => {
  const { user, input, saves } = await openCell("USD");
  await user.clear(input);
  await user.keyboard("12,50");
  await user.paste("9");
  expect(shown(input)).toBe("$12.50");
  await saves(1250);
});

for (const [currency, pasted, text, typed, amount] of [
  ["USD", "12.", "$12.", "5", 1250],
  ["EUR", "12.", "12, €", "5", 1250],
  ["USD", "$1,234.", "$1,234.", "56", 123_456],
  ["JPY", "12.", "¥12.", "5", 1250],
  ["JPY", "12.", "¥12.", "000", 1_200_000],
  ["JPY", "12,", "¥12", "5", 12_500],
] as const) {
  test(`${typed} typed after ${pasted} is pasted in a ${currency} field goes on from its separator`, async () => {
    const { user, input, saves } = await openCell(currency);
    input.select();
    await user.paste(pasted);
    expect(shown(input)).toBe(text);
    await user.keyboard(typed);
    await saves(amount);
  });
}

test("a digit typed after composing １２。 in a dollar field is a decimal", async () => {
  const { user, input, saves } = await openCell("USD");
  await user.clear(input);
  compose(input, ["１", "１２", "１２。"]);
  expect(shown(input)).toBe("$12.");
  await user.keyboard("5");
  await saves(1250);
});

test("a third decimal typed after a stored yen fraction is ignored", async () => {
  const { user, input, saves } = await openCell("JPY", 123_425);
  caretAfter(input, ".25");
  await user.keyboard("0");
  expect(shown(input)).toBe("¥1,234.25");
  await user.keyboard("{Backspace}6");
  await saves(123_426);
});

for (const currency of CURRENCIES) {
  const locale = getCurrencyLocale(currency);
  const own = ownDecimal(currency);
  for (const [kind, typed] of [
    ["a whole amount", "1234567"],
    ["an amount with decimals", "12345.67"],
  ] as const) {
    test(`${currency} saves ${kind} as typed, and what is left after each Backspace`, async () => {
      const { user, input, saved } = openForm(currency);
      await user.click(input);
      await user.keyboard(typed.replace(".", own));
      for (let left: string = typed; left !== ""; left = left.slice(0, -1)) {
        expect([left, await saved()]).toEqual([left, Math.round(Number(left) * 100)]);
        const decimals = left.split(".")[1]?.length ?? 0;
        if (!left.endsWith(".")) {
          const written = new Intl.NumberFormat(locale, {
            style: "currency",
            currency,
            minimumFractionDigits: decimals,
            maximumFractionDigits: 2,
          }).format(Number(left));
          expect(shown(input)).toBe(plain(written));
        }
        await user.keyboard("{Backspace}");
      }
      expect(input.value).toBe("");
      expect(await saved()).toBe(0);
    });
  }
}
