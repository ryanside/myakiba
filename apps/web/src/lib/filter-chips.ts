import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { OrdersPageSearch } from "@myakiba/contracts/orders/schema";
import { CURRENCIES } from "@myakiba/contracts/shared/constants";
import type { Currency, DateFormat } from "@myakiba/contracts/shared/types";
import { formatCurrencyFromMinorUnits } from "@myakiba/utils/currency";
import { formatDateOnlyForDisplay } from "@/lib/date-display";
import { isPresetRange } from "@/lib/date-presets";
import type { DatePreset } from "@/lib/date-presets";
import { RELEASE_MONTH_LABELS } from "@/lib/release-month";
import { shopName } from "@/lib/shop-name";

type WithoutChip = "sort" | "order" | "search";

export type ChipFilters = Omit<CollectionFilters, WithoutChip> &
  Omit<OrdersPageSearch, WithoutChip>;
export type FilterKey = keyof ChipFilters;
export type KeyOf<Search, Value> = {
  [Key in keyof Search]-?: NonNullable<Search[Key]> extends Value ? Key : never;
}[keyof Search];
type ChipKeyOf<Value> = KeyOf<ChipFilters, Value>;

export type ClearedFilters = Partial<Record<FilterKey, undefined>>;

export type Formats = {
  readonly currency: Currency;
  readonly locale: string;
  readonly dateFormat: DateFormat;
  readonly entryName: (id: string) => string;
  readonly today: string;
  readonly presetsOf: (start: FilterKey) => readonly DatePreset[];
};

type FilterChip = {
  readonly keys: readonly FilterKey[];
  readonly title: string;
  readonly value: (filters: ChipFilters, formats: Formats) => string | undefined;
  readonly namesItself?: boolean;
};

function chip<Key extends FilterKey>(
  keys: readonly Key[],
  title: string,
  value: FilterChip["value"],
  { namesItself = false } = {},
): Record<Key, FilterChip> {
  const shared: FilterChip = { keys, title, value, namesItself };
  return Object.fromEntries(keys.map((key) => [key, shared])) as Record<Key, FilterChip>;
}

function values<Key extends ChipKeyOf<readonly string[]>>(
  key: Key,
  label: string,
  nameOf: (value: string, formats: Formats) => string = (value) => value,
) {
  return chip([key], label, (filters, formats) => {
    const chosen: readonly string[] = filters[key] ?? [];
    if (chosen.length === 0) return;
    return chosen.map((value) => nameOf(value, formats)).join(", ");
  });
}

type ShowAmount = (minorUnits: number, filters: ChipFilters, formats: Formats) => string;

const inUserCurrency: ShowAmount = (minorUnits, _filters, { currency, locale }) =>
  formatCurrencyFromMinorUnits(minorUnits, currency, locale);

export const releasePriceCurrency = (relCurrency: readonly string[] = []): Currency | undefined =>
  relCurrency.length === 1 ? CURRENCIES.find((known) => known === relCurrency[0]) : undefined;

const unconvertedReleasePrice: ShowAmount = (minorUnits, { relCurrency }, { locale }) => {
  const currency = releasePriceCurrency(relCurrency);
  if (currency) return formatCurrencyFromMinorUnits(minorUnits, currency, locale);
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: minorUnits % 100 === 0 ? 0 : 2,
  }).format(minorUnits / 100);
};

function amounts<Min extends ChipKeyOf<number>, Max extends ChipKeyOf<number>>(
  min: Min,
  max: Max,
  label: string,
  show: ShowAmount = inUserCurrency,
) {
  return chip<Min | Max>([min, max], label, (filters, formats) => {
    const shown = (amount: number) => show(amount, filters, formats);
    const least: number | undefined = filters[min];
    const most: number | undefined = filters[max];
    if (least === undefined) return most === undefined ? undefined : `${shown(most)} or less`;
    if (most === undefined) return `${shown(least)} or more`;
    return `${shown(least)} – ${shown(most)}`;
  });
}

function dateRange(
  startKey: FilterKey,
  start: string | undefined,
  end: string | undefined,
  { dateFormat, presetsOf, today }: Formats,
): string | undefined {
  const shown = (date: string) => formatDateOnlyForDisplay(date, dateFormat);
  if (!start) return end ? `until ${shown(end)}` : undefined;
  if (!end) return `from ${shown(start)}`;
  const preset = presetsOf(startKey).find((known) => isPresetRange(known, { start, end }, today));
  return preset ?? `${shown(start)} – ${shown(end)}`;
}

function dates<Start extends ChipKeyOf<string>, End extends ChipKeyOf<string>>(
  start: Start,
  end: End,
  label: string,
) {
  return chip<Start | End>([start, end], label, (filters, formats) =>
    dateRange(start, filters[start], filters[end], formats),
  );
}

const FILTER_CHIPS = {
  ...chip(["ids"], "Just added", ({ ids = [] }) =>
    ids.length === 0 ? undefined : `${ids.length} ${ids.length === 1 ? "item" : "items"}`,
  ),
  ...values("status", "Status"),
  ...chip(
    ["paid"],
    "Paid",
    ({ paid }) => {
      if (paid === undefined) return;
      return paid ? "Paid" : "Unpaid";
    },
    { namesItself: true },
  ),
  ...chip(["overdue"], "Overdue", ({ overdue }) => (overdue ? "Overdue" : undefined), {
    namesItself: true,
  }),
  ...values("category", "Category"),
  ...values("entries", "Entries", (id, { entryName }) => entryName(id)),
  ...values("shop", "Shop", shopName),
  ...values("scale", "Scale"),
  ...values("tags", "Tags"),
  ...values("condition", "Condition"),
  ...values("shipMethod", "Shipping Method"),
  ...amounts("paidMin", "paidMax", "Price"),
  ...amounts("totalMin", "totalMax", "Total"),
  ...amounts("shippingFeeMin", "shippingFeeMax", "Shipping Fee"),
  ...chip(["paidItemsMin"], "Paid Items", ({ paidItemsMin }) =>
    paidItemsMin === undefined ? undefined : `${paidItemsMin} or more`,
  ),
  ...chip(
    ["releaseMonth", "releaseDateStart", "releaseDateEnd"],
    "Release Date",
    ({ releaseMonth, releaseDateStart, releaseDateEnd }, formats) =>
      releaseMonth === undefined
        ? dateRange("releaseDateStart", releaseDateStart, releaseDateEnd, formats)
        : RELEASE_MONTH_LABELS[releaseMonth],
  ),
  ...dates("relDateStart", "relDateEnd", "Release Date"),
  ...dates("orderDateStart", "orderDateEnd", "Order Date"),
  ...dates("payDateStart", "payDateEnd", "Payment Date"),
  ...dates("shipDateStart", "shipDateEnd", "Shipping Date"),
  ...dates("colDateStart", "colDateEnd", "Collection Date"),
  ...dates("expenseDateStart", "expenseDateEnd", "Expense Date"),
  ...chip(["undated"], "No date", ({ undated }) => (undated ? "No date" : undefined), {
    namesItself: true,
  }),
  ...amounts("relPriceMin", "relPriceMax", "Release Price", unconvertedReleasePrice),
  ...values("relCurrency", "Release Price Currency"),
} satisfies Record<FilterKey, FilterChip>;

const CHIPS: ReadonlySet<FilterChip> = new Set(Object.values(FILTER_CHIPS));

const NO_VALUE = "Any";

export const filterTitle = (key: FilterKey): string => FILTER_CHIPS[key].title;

export const filterValue = (
  key: FilterKey,
  filters: ChipFilters,
  formats: Formats,
): string | undefined => FILTER_CHIPS[key].value(filters, formats);

export type ActiveChip = { readonly keys: readonly FilterKey[]; readonly text: string };

/** `held` is a filter whose chip stays without a value to show, because its editor is open under it. */
export function activeChips(
  filters: ChipFilters,
  formats: Formats,
  held?: { readonly key: FilterKey; readonly filters: ChipFilters },
): readonly ActiveChip[] {
  return [...CHIPS].flatMap(({ keys, title, value, namesItself }) => {
    const isHeld = held !== undefined && keys.includes(held.key);
    const shown =
      value(filters, formats) ?? (isHeld ? (value(held.filters, formats) ?? NO_VALUE) : undefined);
    if (shown === undefined) return [];
    return [{ keys, text: namesItself ? shown : `${title}: ${shown}` }];
  });
}
