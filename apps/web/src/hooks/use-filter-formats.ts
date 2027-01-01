import { useEntryNames } from "@/hooks/use-entry-names";
import { useToday } from "@/hooks/use-today";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import type { ChipFilters, Formats } from "@/lib/filter-chips";
import { keysOf } from "@/lib/filter-fields";
import type { PageFilters } from "@/lib/filter-fields";

export function useFilterFormats(page: PageFilters, filters: ChipFilters): Formats {
  const { currency, locale, dateFormat } = useUserPreferences();
  const entryName = useEntryNames(filters.entries);
  const today = useToday();
  const dateFields = page.fieldGroups.flat().filter((field) => field.kind === "dates");
  return {
    currency,
    locale,
    dateFormat,
    entryName,
    today,
    presetsOf: (start) => dateFields.find((field) => keysOf(field).includes(start))?.presets ?? [],
  };
}
