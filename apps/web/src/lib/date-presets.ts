import { addMonths, format, parseISO, subDays } from "date-fns";
import { getDateOnlyMonthBounds } from "@myakiba/utils/date-only";

/** Days as `yyyy-MM-dd`. A missing end is open. */
export type DateRange = { readonly start?: string; readonly end?: string };
type ClosedRange = Required<DateRange>;

function monthFrom(today: string, offset: number): ClosedRange {
  const month = addMonths(parseISO(today), offset);
  return getDateOnlyMonthBounds(month.getFullYear(), month.getMonth() + 1);
}

function yearFrom(today: string, offset: number): ClosedRange {
  const year = parseISO(today).getFullYear() + offset;
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

const PRESET_RANGES = {
  "Last 30 days": (today) => ({
    start: format(subDays(parseISO(today), 29), "yyyy-MM-dd"),
    end: today,
  }),
  "This month": (today) => monthFrom(today, 0),
  "Next month": (today) => monthFrom(today, 1),
  "Last month": (today) => monthFrom(today, -1),
  "This year": (today) => yearFrom(today, 0),
  "Next year": (today) => yearFrom(today, 1),
  "Last year": (today) => yearFrom(today, -1),
} satisfies Record<string, (today: string) => ClosedRange>;

export type DatePreset = keyof typeof PRESET_RANGES;

export const PAST_PRESETS = [
  "Last 30 days",
  "This month",
  "Last month",
  "This year",
  "Last year",
] as const satisfies readonly DatePreset[];

export const presetRange = (preset: DatePreset, today: string): ClosedRange =>
  PRESET_RANGES[preset](today);

export function isPresetRange(preset: DatePreset, { start, end }: DateRange, today: string) {
  const range = presetRange(preset, today);
  return range.start === start && range.end === end;
}
