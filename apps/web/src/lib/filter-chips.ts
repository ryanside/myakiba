import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { OrdersPageSearch } from "@myakiba/contracts/orders/schema";
import { CURRENCIES } from "@myakiba/contracts/shared/constants";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { formatDateOnlyForDisplay } from "@/lib/date-display";
import { RELEASE_MONTH_LABELS } from "@/lib/release-month";

type WithoutChip = "limit" | "offset" | "sort" | "order" | "search";

/** Every filter that can narrow the Collection or Orders page. */
export type ChipFilters = Omit<CollectionFilters, WithoutChip> &
  Omit<OrdersPageSearch, WithoutChip>;
type FilterKey = keyof ChipFilters;
type KeyOf<Value> = {
  [Key in FilterKey]-?: NonNullable<ChipFilters[Key]> extends Value ? Key : never;
}[FilterKey];

export type ClearedFilters = Partial<Record<FilterKey, undefined>>;

type Formats = {
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly entryName: (id: string) => string;
};

type FilterChip = {
  /** The filters one chip shows and removes together, such as both ends of a range. */
  readonly keys: readonly FilterKey[];
  /** The chip's text, or undefined when its filters narrow nothing. */
  readonly text: (filters: ChipFilters, formats: Formats) => string | undefined;
};

function chip<Key extends FilterKey>(
  keys: readonly Key[],
  text: FilterChip["text"],
): Record<Key, FilterChip> {
  const shared: FilterChip = { keys, text };
  return Object.fromEntries(keys.map((key) => [key, shared])) as Record<Key, FilterChip>;
}

function values<Key extends KeyOf<readonly string[]>>(
  key: Key,
  label: string,
  nameOf: (value: string, formats: Formats) => string = (value) => value,
) {
  return chip([key], (filters, formats) => {
    const chosen: readonly string[] = filters[key] ?? [];
    if (chosen.length === 0) return;
    return `${label}: ${chosen.map((value) => nameOf(value, formats)).join(", ")}`;
  });
}

type ShowAmount = (minorUnits: number, filters: ChipFilters, formats: Formats) => string;

const inUserCurrency: ShowAmount = (minorUnits, _filters, { currency, locale }) =>
  formatCurrencyFromMinorUnits(minorUnits, currency, locale);

/**
 * The server compares each release's own price, unconverted. So the amount has a currency only when
 * the page is filtered to one, and is a plain number when several can match.
 */
const inReleaseCurrency: ShowAmount = (minorUnits, { relCurrency = [] }, { locale }) => {
  const currency =
    relCurrency.length === 1 ? CURRENCIES.find((known) => known === relCurrency[0]) : undefined;
  if (currency) return formatCurrencyFromMinorUnits(minorUnits, currency, locale);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: minorUnits % 100 === 0 ? 0 : 2,
  }).format(minorUnits / 100);
};

function amounts<Min extends KeyOf<number>, Max extends KeyOf<number>>(
  min: Min,
  max: Max,
  label: string,
  show: ShowAmount = inUserCurrency,
) {
  return chip<Min | Max>([min, max], (filters, formats) => {
    const shown = (amount: number) => show(amount, filters, formats);
    const least: number | undefined = filters[min];
    const most: number | undefined = filters[max];
    if (least === undefined)
      return most === undefined ? undefined : `${label}: ${shown(most)} or less`;
    if (most === undefined) return `${label}: ${shown(least)} or more`;
    return `${label}: ${shown(least)} – ${shown(most)}`;
  });
}

function dateRange(
  label: string,
  start: string | undefined,
  end: string | undefined,
  { dateFormat }: Formats,
): string | undefined {
  const shown = (date: string) => formatDateOnlyForDisplay(date, dateFormat);
  if (!start) return end ? `${label}: until ${shown(end)}` : undefined;
  if (!end) return `${label}: from ${shown(start)}`;
  return `${label}: ${shown(start)} – ${shown(end)}`;
}

function dates<Start extends KeyOf<string>, End extends KeyOf<string>>(
  start: Start,
  end: End,
  label: string,
) {
  return chip<Start | End>([start, end], (filters, formats) =>
    dateRange(label, filters[start], filters[end], formats),
  );
}

/** The chip of every filter key, in the order the chips show. A key without one is a type error. */
const FILTER_CHIPS = {
  ...chip(["ids"], ({ ids = [] }) =>
    ids.length === 0
      ? undefined
      : `Just added: ${ids.length} ${ids.length === 1 ? "item" : "items"}`,
  ),
  ...values("status", "Status"),
  ...chip(["paid"], ({ paid }) => {
    if (paid === undefined) return;
    return paid ? "Paid" : "Unpaid";
  }),
  ...chip(["overdue"], ({ overdue }) => (overdue ? "Overdue" : undefined)),
  ...values("category", "Category"),
  ...values("entries", "Entries", (id, { entryName }) => entryName(id)),
  ...values("shop", "Shop"),
  ...values("scale", "Scale"),
  ...values("tags", "Tags"),
  ...values("condition", "Condition"),
  ...values("shipMethod", "Shipping Method"),
  ...amounts("paidMin", "paidMax", "Price"),
  ...amounts("totalMin", "totalMax", "Total"),
  ...amounts("shippingFeeMin", "shippingFeeMax", "Shipping Fee"),
  ...chip(["paidItemsMin"], ({ paidItemsMin }) =>
    paidItemsMin === undefined ? undefined : `Paid Items: ${paidItemsMin} or more`,
  ),
  // A chosen month replaces the typed dates, so the three are one filter.
  ...chip(
    ["releaseMonth", "releaseDateStart", "releaseDateEnd"],
    ({ releaseMonth, releaseDateStart, releaseDateEnd }, formats) =>
      releaseMonth === undefined
        ? dateRange("Release Date", releaseDateStart, releaseDateEnd, formats)
        : `Release Date: ${RELEASE_MONTH_LABELS[releaseMonth]}`,
  ),
  ...dates("relDateStart", "relDateEnd", "Release Date"),
  ...dates("orderDateStart", "orderDateEnd", "Order Date"),
  ...dates("payDateStart", "payDateEnd", "Payment Date"),
  ...dates("shipDateStart", "shipDateEnd", "Shipping Date"),
  ...dates("colDateStart", "colDateEnd", "Collection Date"),
  ...dates("expenseDateStart", "expenseDateEnd", "Expense Date"),
  // The words of the Expenses line that opens the page with this filter.
  ...chip(["undated"], ({ undated }) => (undated ? "No date" : undefined)),
  ...amounts("relPriceMin", "relPriceMax", "Release Price", inReleaseCurrency),
  ...values("relCurrency", "Release Price Currency"),
} satisfies Record<FilterKey, FilterChip>;

const CHIPS: ReadonlySet<FilterChip> = new Set(Object.values(FILTER_CHIPS));

export type ActiveChip = { readonly keys: readonly FilterKey[]; readonly text: string };

export function activeChips(filters: ChipFilters, formats: Formats): readonly ActiveChip[] {
  return [...CHIPS].flatMap(({ keys, text }) => {
    const shown = text(filters, formats);
    return shown === undefined ? [] : [{ keys, text: shown }];
  });
}
