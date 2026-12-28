import {
  currencyFractionDigits,
  minorUnitsToMajorString,
  parseMoneyInputToMinorUnits,
} from "@myakiba/utils/currency";
import * as z from "zod";

export { parseMoneyInputToMinorUnits } from "@myakiba/utils/currency";

export const MONEY_INPUT_HINT = "Enter an amount like 1,234";

export function zeroPlaceholder(currency: string): string {
  return (0).toFixed(currencyFractionDigits(currency));
}

export const moneyInput = z
  .string()
  .refine((text) => parseMoneyInputToMinorUnits(text).isOk(), MONEY_INPUT_HINT);

export function acceptedMoneyToMinorUnits(text: string): number {
  return parseMoneyInputToMinorUnits(text).unwrap(
    `a submitted money field holds ${JSON.stringify(text)}, which its moneyInput validator rejects`,
  );
}

export function optionalMinorUnits(text: string): number | undefined {
  return text.trim() === "" ? undefined : acceptedMoneyToMinorUnits(text);
}

export function isNoPrice(minorUnits: number): boolean {
  return minorUnits === 0;
}

export function moneyDraft(minorUnits: number, currency: string): string {
  const text = minorUnitsToMajorString(minorUnits);
  return currencyFractionDigits(currency) === 0 ? text.replace(/\.00$/, "") : text;
}

export function priceDraft(minorUnits: number, currency: string): string {
  return isNoPrice(minorUnits) ? "" : moneyDraft(minorUnits, currency);
}
