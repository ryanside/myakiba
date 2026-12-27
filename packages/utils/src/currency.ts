import { Result } from "better-result";
import { MoneyInputInvalid } from "./errors/money-input-invalid";

export function formatCurrencyFromMinorUnits(
  valueMinorUnits: number,
  currency: string,
  locale: Intl.LocalesArgument,
  options: { readonly compact?: boolean } = {},
): string {
  const amountMajorUnits = valueMinorUnits / 100;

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
  if (fraction.length > 2) return Result.err(new MoneyInputInvalid(input, "precision"));
  const minorUnits = Number(`${whole.replaceAll(",", "")}${fraction.padEnd(2, "0")}`);
  return Number.isSafeInteger(minorUnits)
    ? Result.ok(minorUnits)
    : Result.err(new MoneyInputInvalid(input, "unsafe_integer"));
}

export function minorUnitsToMajorString(valueMinorUnits: number): string {
  const isNegative = valueMinorUnits < 0;
  const absValue = Math.abs(valueMinorUnits);
  const whole = Math.floor(absValue / 100);
  const fraction = absValue % 100;
  const major = `${whole}.${fraction.toString().padStart(2, "0")}`;
  return isNegative ? `-${major}` : major;
}
