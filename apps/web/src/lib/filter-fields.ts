import type { Currency } from "@myakiba/contracts/shared/types";
import type { ReleaseMonth } from "@myakiba/contracts/orders/schema";
import type { VocabularyResponse } from "@myakiba/contracts/vocabulary/schema";
import { isPresetRange, presetRange } from "@/lib/date-presets";
import type { DatePreset, DateRange } from "@/lib/date-presets";
import type { ChipFilters, ClearedFilters, FilterKey, KeyOf } from "@/lib/filter-chips";
import { RELEASE_MONTH_LABELS, releaseMonthRange } from "@/lib/release-month";
import { vocabularyLabel, vocabularyTerms } from "@/lib/vocabulary-filters";
import type { VocabularyList } from "@/lib/vocabulary-filters";

type OptionOf<Values> =
  NonNullable<Values> extends readonly (infer Option extends string)[] ? Option : never;

type OptionsField<Search> = {
  [Key in KeyOf<Search, readonly string[]>]: {
    readonly kind: "options";
    readonly key: Key;
    readonly options: readonly {
      readonly value: OptionOf<Search[Key]>;
      readonly color?: string;
    }[];
  };
}[KeyOf<Search, readonly string[]>];

type VocabularyField<Search> = {
  readonly kind: "vocabulary";
  readonly key: KeyOf<Search, readonly string[]>;
  readonly list: VocabularyList;
};

type EntriesField<Search> = {
  readonly kind: "entries";
  readonly key: KeyOf<Search, readonly string[]>;
};

type DatesField<Search> = {
  readonly kind: "dates";
  readonly from: KeyOf<Search, string>;
  readonly to: KeyOf<Search, string>;
  readonly presets: readonly DatePreset[];
  /** Holds This month and Next month by name, so they move on with the calendar. */
  readonly month?: KeyOf<Search, ReleaseMonth>;
};

type AmountsField<Search> = {
  readonly kind: "amounts";
  readonly min: KeyOf<Search, number>;
  readonly max: KeyOf<Search, number>;
  /** The currency the amounts are in when it is not the collector's, or undefined when unknown. */
  readonly currencyOf?: (search: Search) => Currency | undefined;
};

export type FilterField<Search = ChipFilters> =
  | OptionsField<Search>
  | VocabularyField<Search>
  | EntriesField<Search>
  | DatesField<Search>
  | AmountsField<Search>;

type FieldOf<Kind extends FilterField["kind"]> = Extract<FilterField, { readonly kind: Kind }>;
export type PickedField = FieldOf<"options" | "vocabulary">;
export type ListField = PickedField | FieldOf<"entries">;
export type DateField = FieldOf<"dates">;
export type AmountField = FieldOf<"amounts">;

export type Change<Search = ChipFilters> = (current: Search) => Partial<Search>;
export type SetFilters = (change: Change) => void;

/** A filter that a quick filter pill shows. The menu offers it only to a search. */
export type QuickOption<Search = ChipFilters> = {
  readonly label: string;
  readonly of?: FilterKey;
  readonly isOn: (search: Search) => boolean;
  readonly toggle: Change<Search>;
};

export type PageFilters<Search = ChipFilters> = {
  readonly noun: "order" | "item";
  readonly fieldGroups: readonly (readonly FilterField<Search>[])[];
  readonly quickOptions: readonly QuickOption<Search>[];
  /** The filters without those that the pressed pills show. */
  readonly withoutPills: (search: Search) => Search;
  /** What is left of a field's filter once its chip is removed. */
  readonly withoutChip: (search: Search, cleared: ClearedFilters) => Partial<Search>;
};

export function keysOf(field: FilterField): readonly [FilterKey, ...FilterKey[]] {
  switch (field.kind) {
    case "dates":
      return field.month ? [field.from, field.to, field.month] : [field.from, field.to];
    case "amounts":
      return [field.min, field.max];
    default:
      return [field.key];
  }
}

export const idOf = (field: FilterField): FilterKey => keysOf(field)[0];

export const isSet = (field: FilterField, filters: ChipFilters): boolean =>
  keysOf(field).some((key) => {
    const value = filters[key];
    return Array.isArray(value) ? value.length > 0 : value !== undefined;
  });

export const clearedOf = (keys: readonly FilterKey[]): ClearedFilters =>
  Object.fromEntries(keys.map((key) => [key, undefined]));

export const chosenIn = (field: FilterField, filters: ChipFilters): readonly string[] =>
  field.kind === "dates" || field.kind === "amounts" ? [] : (filters[field.key] ?? []);

export const toggleOption =
  (field: ListField, value: string): Change =>
  (current) => {
    const chosen = chosenIn(field, current);
    const next = chosen.includes(value)
      ? chosen.filter((other) => other !== value)
      : [...chosen, value];
    return { [field.key]: next.length > 0 ? next : undefined };
  };

export type FieldOption = {
  readonly value: string;
  readonly label: string;
  readonly count?: number;
  readonly color?: string;
};

export function optionsOf(
  field: PickedField,
  vocabulary: VocabularyResponse | undefined,
): readonly FieldOption[] {
  if (field.kind === "options")
    return field.options.map(({ value, color }) => ({ value, label: value, color }));
  if (!vocabulary) return [];
  return vocabularyTerms(field.list, vocabulary).map(({ value, count }) => ({
    value,
    label: vocabularyLabel(field.list, value),
    count,
  }));
}

/** The chosen options first. One that the list no longer holds is added, so it can be unchosen. */
export function chosenFirst(
  field: PickedField,
  options: readonly FieldOption[],
  chosen: readonly string[],
): readonly FieldOption[] {
  const isListed = new Set(options.map(({ value }) => value));
  const isChosen = new Set(chosen);
  const unlisted = chosen
    .filter((value) => !isListed.has(value))
    .map((value) => ({
      value,
      label: field.kind === "vocabulary" ? vocabularyLabel(field.list, value) : value,
    }));
  return [
    ...unlisted,
    ...options.filter(({ value }) => isChosen.has(value)),
    ...options.filter(({ value }) => !isChosen.has(value)),
  ];
}

const namedMonth = (preset: DatePreset): ReleaseMonth | undefined => {
  if (preset === RELEASE_MONTH_LABELS.this) return "this";
  return preset === RELEASE_MONTH_LABELS.next ? "next" : undefined;
};

export function rangeIn(field: DateField, filters: ChipFilters, today: string): DateRange {
  const month = field.month && filters[field.month];
  return month
    ? releaseMonthRange(month, today)
    : { start: filters[field.from], end: filters[field.to] };
}

export const isBackwards = ({ start, end }: DateRange): boolean =>
  start !== undefined && end !== undefined && start > end;

export const withRange = (field: DateField, { start, end }: DateRange): Partial<ChipFilters> => ({
  ...clearedOf(keysOf(field)),
  [field.from]: start,
  [field.to]: end,
});

export const isPresetOn = (
  field: DateField,
  preset: DatePreset,
  filters: ChipFilters,
  today: string,
): boolean => isPresetRange(preset, rangeIn(field, filters, today), today);

export const togglePreset =
  (field: DateField, preset: DatePreset, today: string): Change =>
  (current) => {
    if (isPresetOn(field, preset, current, today)) return clearedOf(keysOf(field));
    const month = field.month && namedMonth(preset);
    return field.month && month
      ? { ...clearedOf(keysOf(field)), [field.month]: month }
      : withRange(field, presetRange(preset, today));
  };
