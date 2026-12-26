import { useState } from "react";
import type { ChangeEvent, ClipboardEvent, ComponentProps, CompositionEvent } from "react";
import { currencyFractionDigits } from "@myakiba/utils/currency";
import { caretInShown, editBetween, readMoneyEdit, readMoneyText } from "@/lib/money-text";
import type { MoneyEdit, MoneyStyle } from "@/lib/money-text";
import { Input } from "@/components/ui/input";

/** ISO 4217's code for an amount in no currency. It shows as a plain number with up to two decimals. */
export const NO_CURRENCY = "XXX";
/** The most Intl.NumberFormat takes for minimumIntegerDigits. */
const MAX_INTEGER_DIGITS = 21;

const formattersCache = new Map<string, Intl.NumberFormat>();
const moneyStyleCache = new Map<string, MoneyStyle>();

interface CurrencyInLocale {
  readonly currency: string;
  readonly locale: string;
}

function getCachedFormatter(
  { locale, currency }: CurrencyInLocale,
  minimumIntegerDigits = 1,
  minimumFractionDigits = 0,
): Intl.NumberFormat {
  const key = `${locale}|${currency}|${minimumIntegerDigits}|${minimumFractionDigits}`;
  const cached = formattersCache.get(key);
  if (cached) return cached;

  const formatter = new Intl.NumberFormat(locale, {
    style: currency === NO_CURRENCY ? "decimal" : "currency",
    currency,
    minimumIntegerDigits,
    minimumFractionDigits,
    maximumFractionDigits: 2,
  });
  formattersCache.set(key, formatter);
  return formatter;
}

function getMoneyStyle(opts: CurrencyInLocale): MoneyStyle {
  const key = `${opts.locale}|${opts.currency}`;
  const cached = moneyStyleCache.get(key);
  if (cached) return cached;

  const parts = getCachedFormatter(opts).formatToParts(1234.5);
  const style: MoneyStyle = {
    symbol: parts.find((part) => part.type === "currency")?.value ?? "",
    decimal: parts.find((part) => part.type === "decimal")?.value ?? ".",
    hasDecimals: currencyFractionDigits(opts.currency) > 0,
  };
  moneyStyleCache.set(key, style);
  return style;
}

/** Formats an amount held as digits with at most one dot, keeping a trailing dot that was typed. */
function formatAmount(amount: string, opts: CurrencyInLocale): string {
  const [whole = "", fraction = ""] = amount.split(".");
  if (!whole && !fraction) return "";

  const decimals = fraction.slice(0, 2);
  const result = getCachedFormatter(
    opts,
    Math.min(Math.max(whole.length, 1), MAX_INTEGER_DIGITS),
    decimals.length,
  ).format(Number(`${whole}.${decimals}`));

  if (!amount.includes(".") || decimals) return result;
  const { decimal } = getMoneyStyle(opts);
  return /^[^\d\s]+/.test(result)
    ? result.replace(/(\d)$/, `$1${decimal}`)
    : result.replace(/(\d)(\s*)([^\d\s]*)$/, `$1${decimal}$2$3`);
}

const isStoredAmountText = (value: string): boolean => /^\d*\.?\d{0,2}$/.test(value);

type MaskInputProps = CurrencyInLocale &
  Omit<
    ComponentProps<"input">,
    | "value"
    | "defaultValue"
    | "inputMode"
    | "onChange"
    | "onPaste"
    | "onCompositionStart"
    | "onCompositionEnd"
  > & {
    readonly value: string;
    readonly onValueChange: (maskedValue: string, unmaskedValue: string) => void;
    readonly invalid?: boolean;
  };

interface Composing {
  readonly shown: string;
  readonly text: string;
}

interface GuessedDecimals extends CurrencyInLocale {
  readonly shown: string;
}

/** A field that holds an amount as text and shows it in its currency's style. */
export function MaskInput({
  value,
  onValueChange,
  onBlur,
  currency,
  locale,
  disabled = false,
  invalid = false,
  ...inputProps
}: MaskInputProps) {
  const [composing, setComposing] = useState<Composing | null>(null);
  const [guessedDecimals, setGuessedDecimals] = useState<GuessedDecimals | null>(null);

  const inLocale = { currency, locale };
  const style = getMoneyStyle(inLocale);
  const displayValue = formatAmount(
    isStoredAmountText(value) ? value : readMoneyText(value, style),
    inLocale,
  );

  if (
    guessedDecimals !== null &&
    (guessedDecimals.shown !== displayValue ||
      guessedDecimals.currency !== currency ||
      guessedDecimals.locale !== locale)
  ) {
    setGuessedDecimals(null);
  }

  const applyMoneyEdit = (input: HTMLInputElement, edit: MoneyEdit) => {
    const reading = readMoneyEdit(edit, style);
    const shown = formatAmount(reading.amount, inLocale);
    const caret = caretInShown(shown, reading.caret, style);

    input.value = shown;
    input.setSelectionRange(caret, caret);
    setGuessedDecimals(reading.guessedDecimals ? { shown, ...inLocale } : null);
    onValueChange(shown, reading.amount);
  };

  const applyInput = (input: HTMLInputElement) =>
    applyMoneyEdit(input, {
      ...editBetween(displayValue, input.value, input.selectionEnd ?? input.value.length),
      guessedDecimals: guessedDecimals !== null,
    });

  const onChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (composing) setComposing({ ...composing, text: event.target.value });
    else applyInput(event.target);
  };

  const onCompositionEnd = (event: CompositionEvent<HTMLInputElement>) => {
    setComposing(null);
    if (composing?.shown === displayValue) applyInput(event.currentTarget);
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const inserted = event.clipboardData.getData("text");
    if (!inserted) return;

    event.preventDefault();
    const input = event.currentTarget;
    applyMoneyEdit(input, {
      shown: input.value,
      start: input.selectionStart ?? 0,
      end: input.selectionEnd ?? 0,
      inserted,
      guessedDecimals: false,
    });
  };

  return (
    <Input
      aria-invalid={invalid}
      data-disabled={disabled ? "" : undefined}
      data-invalid={invalid ? "" : undefined}
      data-slot="mask-input"
      {...inputProps}
      value={composing?.shown === displayValue ? composing.text : displayValue}
      disabled={disabled}
      inputMode={style.hasDecimals ? "decimal" : "numeric"}
      onBlur={(event) => {
        onBlur?.(event);
        setGuessedDecimals(null);
      }}
      onPaste={onPaste}
      onChange={onChange}
      onCompositionStart={() => setComposing({ shown: displayValue, text: displayValue })}
      onCompositionEnd={onCompositionEnd}
    />
  );
}
