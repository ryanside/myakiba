export interface MoneyStyle {
  readonly symbol: string;
  readonly decimal: string;
  readonly hasDecimals: boolean;
  /** Whether a typed `decimal` starts decimals for sure, whatever number of digits follows it. */
  readonly isDecimalCertain: boolean;
}

/** `inserted` takes the place of `shown` from `start` to `end`, where `shown` is what the field wrote. */
interface TextEdit {
  readonly shown: string;
  readonly start: number;
  readonly end: number;
  readonly inserted: string;
}

interface MoneyReading {
  /** The amount as plain text such as `1234.5`, with every digit the field shows. */
  readonly amount: string;
  /** How many characters of `amount` are before the caret. */
  readonly caret: number;
  /** Whether the decimals start at a separator that a third digit would show to be grouping. */
  readonly guessedDecimals: boolean;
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

/** The first number in `text`, such as `1234.50` in `Rs.1,234.50 each`, to go after `before`. */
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
  guessedDecimals = false,
): MoneyReading {
  const amount = cutDecimals(before + after);
  const caret = cutDecimals(before).length;
  if (amount === "." && !hasDecimals) return { amount: "", caret: 0, guessedDecimals };
  if (amount.startsWith(".")) return { amount: `0${amount}`, caret: caret + 1, guessedDecimals };
  // Zeros after the caret stay, so a digit can take the place of the 1 in 1,000.
  const spareZeros = Math.min(caret, /^0*(?=\d)/.exec(amount)?.[0].length ?? 0);
  return { amount: amount.slice(spareZeros), caret: caret - spareZeros, guessedDecimals };
}

export type MoneyEdit = TextEdit & Pick<MoneyReading, "guessedDecimals">;

/**
 * The amount a money field holds after an edit. In the text the field wrote, separators mean what
 * its currency's locale says. Only what the user inserted can be ambiguous.
 */
export function readMoneyEdit(
  { shown, start, end, inserted, guessedDecimals }: MoneyEdit,
  style: MoneyStyle,
): MoneyReading {
  const characters = amountCharacters(shown, style);
  const before = characters.slice(0, start).join("");
  const after = characters.slice(end).join("");
  const text = halfWidth(inserted);
  const isGuess = guessedDecimals && start === end && before.includes(".");
  const [, numberText = text, separator] = /^(.*\d)?([.,])$/s.exec(text.trimEnd()) ?? [];
  const number = readNumber(numberText, before, style);
  const grouped = (isGuess ? before.replace(".", "") : before) + number;

  if (separator !== undefined) {
    const isOwn = separator === style.decimal;
    if (!isOwn && !style.hasDecimals) return toReading(before + number, after, style);
    if (after.startsWith(".")) return toReading(`${before + number}.`, after.slice(1), style);
    if ((grouped + after).includes(".")) return toReading(before + number, after, style);
    const isCertain = isOwn && style.isDecimalCertain;
    if (!isCertain && after.length >= 3) return toReading(grouped, after, style);
    return toReading(`${grouped}.`, after, style, !isCertain && hasWholeAmount(grouped));
  }

  if (!isGuess || number === "") return toReading(before + number, after, style);
  const decimals = digitsOf((before + number + after).slice(before.indexOf(".")));
  return number.includes(".") || decimals.length > 2
    ? toReading(grouped, after, style)
    : toReading(before + number, after, style, true);
}

export function readMoneyText(text: string, style: MoneyStyle): string {
  const edit = { shown: "", start: 0, end: 0, inserted: text, guessedDecimals: false };
  return readMoneyEdit(edit, style).amount;
}

function commonLength(limit: number, isSame: (index: number) => boolean): number {
  let length = 0;
  while (length < limit && isSame(length)) length += 1;
  return length;
}

/** What the browser changed to turn `shown` into `text`, leaving the caret at `caret`. */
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

/** Where the caret goes in `shown` to have `count` characters of its amount before it. */
export function caretInShown(shown: string, count: number, style: MoneyStyle): number {
  const places = amountCharacters(shown, style).flatMap((character, index) =>
    character === "" ? [] : [index],
  );
  const next = places[count];
  const last = places[count - 1];
  return last === undefined ? (next ?? 0) : last + 1;
}
