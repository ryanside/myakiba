export interface MoneyStyle {
  readonly symbol: string;
  readonly decimal: string;
  readonly hasDecimals: boolean;
}

interface TextEdit {
  readonly shown: string;
  readonly start: number;
  readonly end: number;
  readonly inserted: string;
}

interface MoneyReading {
  readonly amount: string;
  readonly caret: number;
  readonly decimalsMayBeGrouping: boolean;
}

function amountCharacters(shown: string, { symbol, decimal }: MoneyStyle): string[] {
  const symbolStart = shown.indexOf(symbol);
  const symbolEnd = symbolStart + symbol.length;
  return Array.from(shown, (character, index) => {
    if (symbolStart !== -1 && index >= symbolStart && index < symbolEnd) return "";
    if (character === decimal) return ".";
    return /\d/.test(character) ? character : "";
  });
}

/** Input methods write digits and separators in full width, and a dot as an ideographic full stop. */
function halfWidth(text: string): string {
  return text
    .replaceAll(/[\uFF0C\uFF0E\uFF10-\uFF19]/g, (character) => character.normalize("NFKC"))
    .replaceAll(/[。｡]/g, ".")
    .replaceAll(/[、､]/g, ",");
}

const digitsOf = (text: string) => text.replaceAll(/\D/g, "");
const hasWholeAmount = (text: string) => /[1-9]/.test(text);

function readNumber(text: string, before: string, { decimal, hasDecimals }: MoneyStyle): string {
  const withoutAbbreviations = text.replaceAll(/\p{L}[\p{L}/]*\./gu, " ");
  const found = /[.,]?\d+(?:[\s'’]\d{3}(?!\d)|[.,]\d+)*/.exec(withoutAbbreviations);
  if (!found) return "";
  const number = found[0].replaceAll(/[\s'’]/g, "");
  const splitAt = number.search(/[.,]\d+$/);
  if (splitAt === -1) return number;

  const separator = number.charAt(splitAt);
  const whole = number.slice(0, splitAt);
  const decimals = number.slice(splitAt + 1);
  const isOnlySeparator = !/[.,]/.test(whole);
  const looksGrouped =
    (decimals.length === 3 && hasWholeAmount(before + whole)) ||
    (separator !== decimal && !hasDecimals);
  return whole.includes(separator) || (isOnlySeparator && looksGrouped)
    ? digitsOf(number)
    : `${digitsOf(whole)}.${decimals}`;
}

function cutDecimals(text: string): string {
  const point = text.indexOf(".");
  return point === -1 ? text : `${text.slice(0, point)}.${digitsOf(text.slice(point)).slice(0, 2)}`;
}

function toReading(
  before: string,
  after: string,
  { hasDecimals }: MoneyStyle,
  decimalsMayBeGrouping = false,
): MoneyReading {
  const amount = cutDecimals(before + after);
  const caret = cutDecimals(before).length;
  if (amount === "." && !hasDecimals) return { amount: "", caret: 0, decimalsMayBeGrouping };
  if (amount.startsWith("."))
    return { amount: `0${amount}`, caret: caret + 1, decimalsMayBeGrouping };
  const leadingZerosBeforeCaret = Math.min(caret, /^0*(?=\d)/.exec(amount)?.[0].length ?? 0);
  return {
    amount: amount.slice(leadingZerosBeforeCaret),
    caret: caret - leadingZerosBeforeCaret,
    decimalsMayBeGrouping,
  };
}

export type MoneyEdit = TextEdit & Pick<MoneyReading, "decimalsMayBeGrouping">;

export function readMoneyEdit(
  { shown, start, end, inserted, decimalsMayBeGrouping }: MoneyEdit,
  style: MoneyStyle,
): MoneyReading {
  const characters = amountCharacters(shown, style);
  const before = characters.slice(0, start).join("");
  const after = characters.slice(end).join("");
  const text = halfWidth(inserted);
  const isGuess = decimalsMayBeGrouping && start === end && before.includes(".");
  const [, numberText = text, separator] = /^(.*\d)?([.,])$/s.exec(text.trimEnd()) ?? [];
  const number = readNumber(numberText, before, style);
  const grouped = (isGuess ? before.replace(".", "") : before) + number;

  if (separator !== undefined) {
    const isOwn = separator === style.decimal;
    if (!isOwn && !style.hasDecimals) return toReading(before + number, after, style);
    if (after.startsWith(".")) return toReading(`${before + number}.`, after.slice(1), style);
    if ((grouped + after).includes(".")) return toReading(before + number, after, style);
    const separatorMustBeDecimal = isOwn && separator === "." && style.hasDecimals;
    if (!separatorMustBeDecimal && after.length >= 3) return toReading(grouped, after, style);
    return toReading(
      `${grouped}.`,
      after,
      style,
      !separatorMustBeDecimal && hasWholeAmount(grouped),
    );
  }

  if (!isGuess || number === "") return toReading(before + number, after, style);
  const decimals = digitsOf((before + number + after).slice(before.indexOf(".")));
  return number.includes(".") || decimals.length > 2
    ? toReading(grouped, after, style)
    : toReading(before + number, after, style, true);
}

export function readMoneyText(text: string, style: MoneyStyle): string {
  const edit = { shown: "", start: 0, end: 0, inserted: text, decimalsMayBeGrouping: false };
  return readMoneyEdit(edit, style).amount;
}

function commonLength(limit: number, isSame: (index: number) => boolean): number {
  let length = 0;
  while (length < limit && isSame(length)) length += 1;
  return length;
}

export function editBetween(shown: string, text: string, caret: number): TextEdit {
  const kept = commonLength(
    Math.min(shown.length, text.length - caret),
    (index) => shown.at(-1 - index) === text.at(-1 - index),
  );
  const start = commonLength(
    Math.min(shown.length, text.length) - kept,
    (index) => shown[index] === text[index],
  );
  return {
    shown,
    start,
    end: shown.length - kept,
    inserted: text.slice(start, text.length - kept),
  };
}

export function caretInShown(shown: string, count: number, style: MoneyStyle): number {
  const places = amountCharacters(shown, style).flatMap((character, index) =>
    character === "" ? [] : [index],
  );
  const next = places[count];
  const last = places[count - 1];
  return last === undefined ? (next ?? 0) : last + 1;
}
