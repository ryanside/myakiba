import { useMemo, useRef, useState } from "react";
import { FilterIcon } from "@/components/icons/filter-icon";
import { FilterEditor } from "@/components/filters/filter-editor";
import { FilterPopup, StartIn } from "@/components/filters/filter-popup";
import {
  ChoiceRow,
  FilterRow,
  LIST_CLASS,
  MENU_CLASS,
  RowsLoading,
  WITHOUT_CHECK_CLASS,
} from "@/components/filters/filter-rows";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from "@/components/ui/command";
import { ControlLabel, ControlTooltip } from "@/components/ui/control-tooltip";
import { TOOLBAR_LABEL_CLASS } from "@/components/ui/data-toolbar";
import { useRead } from "@/data/client";
import { vocabulary } from "@/data/resources/vocabulary";
import { useFilterFormats } from "@/hooks/use-filter-formats";
import { filterTitle, filterValue } from "@/lib/filter-chips";
import type { ChipFilters, FilterKey, Formats } from "@/lib/filter-chips";
import {
  chosenIn,
  idOf,
  isPresetOn,
  optionsOf,
  toggleOption,
  togglePreset,
} from "@/lib/filter-fields";
import type { Change, FilterField, PageFilters, SetFilters } from "@/lib/filter-fields";
import { findFilters, titleOf } from "@/lib/filter-search";
import type { Found } from "@/lib/filter-search";
import { SubmenuIcon } from "@/lib/icons";
import { vocabularyNoun } from "@/lib/vocabulary-filters";

type Level =
  | { readonly kind: "fields"; readonly left?: FilterKey }
  | {
      readonly kind: "editor";
      readonly field: FilterField;
      readonly chosenAtOpen: readonly string[];
      readonly search?: string;
    };

const FIRST_LEVEL: Level = { kind: "fields" };

export function FilterMenu({
  page,
  filters,
  setFilters,
  total,
}: {
  readonly page: PageFilters;
  readonly filters: ChipFilters;
  readonly setFilters: SetFilters;
  readonly total: number | undefined;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [level, setLevel] = useState<Level>(FIRST_LEVEL);
  const formats = useFilterFormats(page, filters);

  const goBack = (): boolean => {
    if (level.kind === "fields") return false;
    setLevel({ kind: "fields", left: idOf(level.field) });
    return true;
  };

  return (
    <FilterPopup
      trigger={
        <ControlTooltip label="Filters">
          <Button variant="outline" data-filters-trigger="">
            <FilterIcon data-icon="inline-start" />
            <ControlLabel className={TOOLBAR_LABEL_CLASS}>Filters</ControlLabel>
          </Button>
        </ControlTooltip>
      }
      label={level.kind === "fields" ? "Filters" : titleOf(level.field)}
      open={open}
      onOpenChange={(next) => {
        if (next) setLevel(FIRST_LEVEL);
        setOpen(next);
      }}
      onEscape={goBack}
      noun={page.noun}
      total={total}
    >
      {level.kind === "fields" ? (
        <FieldList
          page={page}
          filters={filters}
          formats={formats}
          setFilters={setFilters}
          left={level.left}
          onOpenField={(field, search) =>
            setLevel({ kind: "editor", field, chosenAtOpen: chosenIn(field, filters), search })
          }
        />
      ) : (
        <FilterEditor
          key={idOf(level.field)}
          field={level.field}
          filters={filters}
          formats={formats}
          setFilters={setFilters}
          chosenAtOpen={level.chosenAtOpen}
          search={level.search}
          onBack={goBack}
        />
      )}
    </FilterPopup>
  );
}

const fieldRowId = (key: FilterKey): string => `field ${key}`;

function FieldList({
  page,
  filters,
  formats,
  setFilters,
  left,
  onOpenField,
}: {
  readonly page: PageFilters;
  readonly filters: ChipFilters;
  readonly formats: Formats;
  readonly setFilters: SetFilters;
  readonly left: FilterKey | undefined;
  readonly onOpenField: (field: FilterField, search?: string) => void;
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const { data: terms, isPending, isError } = useRead(vocabulary);
  const fields = page.fieldGroups.flat();
  const found = useMemo(
    () =>
      typed === ""
        ? []
        : findFilters(
            page.fieldGroups.flat(),
            page.quickOptions,
            (field) => optionsOf(field, terms),
            typed,
          ),
    [page, terms, typed],
  );
  const entriesField = fields.find(({ kind }) => kind === "entries");

  const apply = (change: Change): void => {
    setFilters(change);
    if (document.activeElement === input.current) input.current?.select();
  };

  const fieldRow = (field: FilterField) => (
    <FilterRow
      key={idOf(field)}
      value={fieldRowId(idOf(field))}
      onSelect={() => onOpenField(field)}
      className={WITHOUT_CHECK_CLASS}
    >
      <span className="shrink-0">{titleOf(field)}</span>
      <span className="ml-auto min-w-0 truncate text-xs text-muted-foreground">
        {filterValue(idOf(field), filters, formats)}
      </span>
      <SubmenuIcon className="text-muted-foreground" />
    </FilterRow>
  );

  const foundRow = (result: Found) => {
    switch (result.kind) {
      case "field":
        return fieldRow(result.field);
      case "quick": {
        const { label, of, isOn, toggle } = result.option;
        const id = `quick ${label}`;
        return (
          <ChoiceRow
            key={id}
            id={id}
            label={label}
            group={of && filterTitle(of)}
            isOn={isOn(filters)}
            onToggle={() => apply(toggle)}
          />
        );
      }
      case "option": {
        const { field, option } = result;
        const id = `option ${idOf(field)} ${JSON.stringify(option.value)}`;
        return (
          <ChoiceRow
            key={id}
            {...option}
            id={id}
            group={titleOf(field)}
            isOn={chosenIn(field, filters).includes(option.value)}
            isOneOfMany
            onToggle={() => apply(toggleOption(field, option.value))}
          />
        );
      }
      case "preset": {
        const { field, preset } = result;
        const id = `preset ${idOf(field)} ${preset}`;
        return (
          <ChoiceRow
            key={id}
            id={id}
            label={preset}
            group={titleOf(field)}
            isOn={isPresetOn(field, preset, filters, formats.today)}
            onToggle={() => apply(togglePreset(field, preset, formats.today))}
          />
        );
      }
    }
  };

  const unloadedNouns = new Set(
    isError && !terms
      ? fields.flatMap((field) => (field.kind === "vocabulary" ? [vocabularyNoun(field.list)] : []))
      : [],
  );

  return (
    <Command
      label="Filter by"
      shouldFilter={false}
      defaultValue={left && fieldRowId(left)}
      className={MENU_CLASS}
    >
      <CommandInput ref={input} placeholder="Filter by…" value={query} onValueChange={setQuery} />
      <CommandList label="Filters" className={LIST_CLASS}>
        {typed === "" ? (
          page.fieldGroups.map((group) => (
            <CommandGroup key={group.map(idOf).join(" ")} className="not-first:border-t">
              {group.map(fieldRow)}
            </CommandGroup>
          ))
        ) : (
          <>
            {found.length > 0 || entriesField ? (
              <CommandGroup>
                {found.map(foundRow)}
                {entriesField ? (
                  <FilterRow
                    value="search entries"
                    onSelect={() => onOpenField(entriesField, typed)}
                    className={WITHOUT_CHECK_CLASS}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      Search {titleOf(entriesField)} for “{typed}”
                    </span>
                    <SubmenuIcon className="text-muted-foreground" />
                  </FilterRow>
                ) : null}
              </CommandGroup>
            ) : null}
            {isPending ? <RowsLoading /> : null}
            {found.length === 0 && !entriesField && !isPending && unloadedNouns.size === 0 ? (
              <CommandEmpty>No filter found</CommandEmpty>
            ) : null}
            {unloadedNouns.size > 0 ? (
              <p className="px-3 py-2 text-sm text-muted-foreground">
                Couldn&apos;t load your {new Intl.ListFormat("en-US").format(unloadedNouns)}
              </p>
            ) : null}
          </>
        )}
      </CommandList>
      <StartIn part={input} />
    </Command>
  );
}
