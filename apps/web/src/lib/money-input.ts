import {
  currencyFractionDigits,
  minorUnitsToMajorString,
  parseMoneyInputToMinorUnits,
} from "@myakiba/utils/currency";
import * as z from "zod";

export { parseMoneyInputToMinorUnits } from "@myakiba/utils/currency";

export const MONEY_INPUT_HINT = "Enter an amount like 1,234";

/** The placeholder of an amount whose blank reads as zero: "0.00", or "0" in a currency with no decimals. */
export function zeroPlaceholder(currency: string): string {
  return (0).toFixed(currencyFractionDigits(currency));
}

/** Field validator for an amount `parseMoneyInputToMinorUnits` reads. Empty input reads as 0. */
export const moneyInput = z
  .string()
  .refine((text) => parseMoneyInputToMinorUnits(text).isOk(), MONEY_INPUT_HINT);

/** Minor units of an amount its field's `moneyInput` validator already accepted. */
export function acceptedMoneyToMinorUnits(text: string): number {
  return parseMoneyInputToMinorUnits(text).unwrap(
    `a submitted money field holds ${JSON.stringify(text)}, which its moneyInput validator rejects`,
  );
}

/** Minor units of an optional amount its field's `moneyInput` validator already accepted, or undefined when it is empty. */
export function optionalMinorUnits(text: string): number | undefined {
  return text.trim() === "" ? undefined : acceptedMoneyToMinorUnits(text);
}

/** A stored price of 0 is no price. */
export function isNoPrice(minorUnits: number): boolean {
  return minorUnits === 0;
}

/**
 * The text a money field opens with. A whole amount in a currency with no decimals opens without them. A stored fraction,
 * left from another currency, stays in the text, so saving the field untouched keeps it.
 */
export function moneyDraft(minorUnits: number, currency: string): string {
  const text = minorUnitsToMajorString(minorUnits);
  return currencyFractionDigits(currency) === 0 ? text.replace(/\.00$/, "") : text;
}

/** The text a Price field opens with: empty for no price. */
export function priceDraft(minorUnits: number, currency: string): string {
  return isNoPrice(minorUnits) ? "" : moneyDraft(minorUnits, currency);
}
