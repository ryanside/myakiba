import type { DatePreset } from "@/lib/date-presets";
import { filterTitle } from "@/lib/filter-chips";
import { idOf } from "@/lib/filter-fields";
import type {
  DateField,
  FieldOption,
  FilterField,
  PickedField,
  QuickOption,
} from "@/lib/filter-fields";

export const titleOf = (field: FilterField): string => filterTitle(idOf(field));

export type Found =
  | { readonly kind: "field"; readonly field: FilterField }
  | { readonly kind: "quick"; readonly option: QuickOption }
  | { readonly kind: "option"; readonly field: PickedField; readonly option: FieldOption }
  | { readonly kind: "preset"; readonly field: DateField; readonly preset: DatePreset };

type Candidate = {
  readonly found: Found;
  readonly label: string;
  readonly title?: string;
  readonly isFoundByTitle?: boolean;
};

const MOST_SHOWN = 50;
const STARTS = 0;
const STARTS_A_WORD = 1;
const HOLDS = 2;

export function matchRank(label: string, query: string, title = ""): number | undefined {
  const text = label.toLowerCase();
  const typed = query.trim().toLowerCase();
  if (text.startsWith(typed)) return STARTS;
  if (text.split(/[^\p{L}\p{N}]+/u).some((word) => word.startsWith(typed))) return STARTS_A_WORD;
  if (text.includes(typed)) return HOLDS;
  const spaced = typed.replace(/:\s*/u, " ");
  const isTitleAndValue =
    spaced.includes(" ") && `${title} ${label}`.toLowerCase().includes(spaced);
  return isTitleAndValue ? HOLDS : undefined;
}

export function ranked<Row>(
  rows: readonly Row[],
  rankOf: (row: Row) => number | undefined,
): readonly Row[] {
  return rows
    .flatMap((row) => {
      const rank = rankOf(row);
      return rank === undefined ? [] : [{ row, rank }];
    })
    .toSorted((a, b) => a.rank - b.rank)
    .map(({ row }) => row);
}

export function findFilters(
  fields: readonly FilterField[],
  quickOptions: readonly QuickOption[],
  optionsIn: (field: PickedField) => readonly FieldOption[],
  query: string,
): readonly Found[] {
  const candidates: readonly Candidate[] = [
    ...fields.map((field) => ({ found: { kind: "field", field }, label: titleOf(field) }) as const),
    ...quickOptions.map(
      (option) =>
        ({
          found: { kind: "quick", option },
          label: option.label,
          title: option.of && filterTitle(option.of),
          isFoundByTitle: !fields.some((field) => idOf(field) === option.of),
        }) as const,
    ),
    ...fields.flatMap((field): readonly Candidate[] => {
      const title = titleOf(field);
      if (field.kind === "dates")
        return field.presets.map((preset) => ({
          found: { kind: "preset", field, preset },
          label: preset,
          title,
        }));
      if (field.kind !== "options" && field.kind !== "vocabulary") return [];
      return optionsIn(field).map((option) => ({
        found: { kind: "option", field, option },
        label: option.label,
        title,
      }));
    }),
  ];
  return ranked(
    candidates,
    ({ label, title, isFoundByTitle }) =>
      matchRank(label, query, title) ??
      (isFoundByTitle && title ? matchRank(title, query) : undefined),
  )
    .slice(0, MOST_SHOWN)
    .map(({ found }) => found);
}
