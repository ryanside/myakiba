import { Result } from "better-result";
import { MoneyInputInvalid } from "./errors/money-input-invalid";

const DECIMALS_STORED_IN_EVERY_CURRENCY = 2;
const MINOR_UNITS_PER_MAJOR_UNIT = 10 ** DECIMALS_STORED_IN_EVERY_CURRENCY;

export function formatCurrencyFromMinorUnits(
  valueMinorUnits: number,
  currency: string,
  locale: Intl.LocalesArgument,
  options: { readonly compact?: boolean } = {},
): string {
  const amountMajorUnits = valueMinorUnits / MINOR_UNITS_PER_MAJOR_UNIT;

  const formatOptions: Intl.NumberFormatOptions = { style: "currency", currency };
  if (options.compact) {
    formatOptions.notation = "compact";
    formatOptions.maximumFractionDigits = 1;
  }

  // Some ICU builds use a full-width yen sign that Inter lacks.
  return new Intl.NumberFormat(locale, formatOptions)
    .format(amountMajorUnits)
    .replaceAll("\uFFE5", "\u00A5");
}

export function currencyFractionDigits(currency: string): number {
  const { maximumFractionDigits = 2 } = new Intl.NumberFormat("en", {
    style: "currency",
    currency,
  }).resolvedOptions();
  return maximumFractionDigits;
}

export function parseMoneyInputToMinorUnits(input: string): Result<number, MoneyInputInvalid> {
  const text = input.trim();
  if (text === "") return Result.ok(0);
  if (text.startsWith("-")) return Result.err(new MoneyInputInvalid(input, "negative"));
  if (!/^(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)$/.test(text)) {
    return Result.err(new MoneyInputInvalid(input, "format"));
  }
  const [whole = "", fraction = ""] = text.split(".");
  if (fraction.length > DECIMALS_STORED_IN_EVERY_CURRENCY)
    return Result.err(new MoneyInputInvalid(input, "precision"));
  const minorUnits = Number(
    `${whole.replaceAll(",", "")}${fraction.padEnd(DECIMALS_STORED_IN_EVERY_CURRENCY, "0")}`,
  );
  return Number.isSafeInteger(minorUnits)
    ? Result.ok(minorUnits)
    : Result.err(new MoneyInputInvalid(input, "unsafe_integer"));
}

export function minorUnitsToMajorString(valueMinorUnits: number): string {
  const isNegative = valueMinorUnits < 0;
  const absValue = Math.abs(valueMinorUnits);
  const whole = Math.floor(absValue / MINOR_UNITS_PER_MAJOR_UNIT);
  const fraction = absValue % MINOR_UNITS_PER_MAJOR_UNIT;
  const major = `${whole}.${fraction.toString().padStart(DECIMALS_STORED_IN_EVERY_CURRENCY, "0")}`;
  return isNegative ? `-${major}` : major;
}
