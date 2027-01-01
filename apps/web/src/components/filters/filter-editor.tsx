import { useRef, useState } from "react";
import { AmountsEditor } from "@/components/filters/amounts-editor";
import { DatesEditor } from "@/components/filters/dates-editor";
import { EntriesEditor } from "@/components/filters/entries-editor";
import { StartIn } from "@/components/filters/filter-popup";
import {
  ChoiceRow,
  LIST_CLASS,
  MENU_CLASS,
  RowsLoading,
  backOnEmpty,
} from "@/components/filters/filter-rows";
import type { EditorBodyProps } from "@/components/filters/filter-rows";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandList,
} from "@/components/ui/command";
import { useRead } from "@/data/client";
import { vocabulary } from "@/data/resources/vocabulary";
import type { ChipFilters, Formats } from "@/lib/filter-chips";
import {
  chosenFirst,
  chosenIn,
  clearedOf,
  isSet,
  keysOf,
  optionsOf,
  toggleOption,
} from "@/lib/filter-fields";
import type { FieldOption, FilterField, PickedField, SetFilters } from "@/lib/filter-fields";
import { matchRank, ranked, titleOf } from "@/lib/filter-search";
import { PreviousIcon } from "@/lib/icons";
import { vocabularyNoun } from "@/lib/vocabulary-filters";

const MOST_WITHOUT_SEARCH = 7;

type FilterEditorProps = {
  readonly field: FilterField;
  readonly filters: ChipFilters;
  readonly formats: Formats;
  readonly setFilters: SetFilters;
  readonly chosenAtOpen: readonly string[];
  readonly search?: string;
  readonly onBack?: () => void;
};

export function FilterEditor({
  field,
  filters,
  formats,
  setFilters,
  chosenAtOpen,
  search,
  onBack,
}: FilterEditorProps): React.JSX.Element {
  const [timesCleared, setTimesCleared] = useState(0);
  const title = titleOf(field);
  const body = { filters, setFilters, timesCleared };

  return (
    <>
      <div className="flex shrink-0 items-center gap-1 px-2 pt-2 in-data-[slot=sheet-content]:*:data-[slot=button]:h-11 in-data-[slot=sheet-content]:*:data-[slot=button]:min-w-11">
        {onBack ? (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Back to all filters"
            onClick={() => onBack()}
          >
            <PreviousIcon />
          </Button>
        ) : null}
        <h2 className="min-w-0 flex-1 truncate px-1 text-sm font-medium">{title}</h2>
        <Button
          variant="ghost"
          size="sm"
          disabled={!isSet(field, filters)}
          onClick={() => {
            setFilters(() => clearedOf(keysOf(field)));
            setTimesCleared((count) => count + 1);
          }}
        >
          Clear
        </Button>
      </div>
      {field.kind === "options" || field.kind === "vocabulary" ? (
        <PickedEditor {...body} field={field} chosenAtOpen={chosenAtOpen} onBack={onBack} />
      ) : null}
      {field.kind === "entries" ? (
        <EntriesEditor
          {...body}
          field={field}
          entryName={formats.entryName}
          opensOn={search}
          chosenAtOpen={chosenAtOpen}
          onBack={onBack}
        />
      ) : null}
      {field.kind === "dates" ? (
        <DatesEditor {...body} key={timesCleared} field={field} today={formats.today} />
      ) : null}
      {field.kind === "amounts" ? (
        <AmountsEditor {...body} key={timesCleared} field={field} ownCurrency={formats.currency} />
      ) : null}
    </>
  );
}

function PickedEditor({
  field,
  chosenAtOpen,
  onBack,
  ...body
}: EditorBodyProps & {
  readonly field: PickedField;
  readonly chosenAtOpen: readonly string[];
  readonly onBack: (() => void) | undefined;
}): React.JSX.Element {
  const isSaved = field.kind === "vocabulary";
  const { data, isPending, isError } = useRead(vocabulary, undefined, { enabled: isSaved });
  if (isSaved && isPending) return <RowsLoading />;

  const noun = isSaved ? vocabularyNoun(field.list) : "";
  return (
    <>
      {isError && !data ? (
        <p className="p-3 text-sm text-muted-foreground">Couldn&apos;t load your {noun}</p>
      ) : null}
      <OptionList
        {...body}
        field={field}
        options={chosenFirst(field, optionsOf(field, data), chosenAtOpen)}
        emptyText={isError ? null : `No ${noun} yet`}
        onBack={onBack}
      />
    </>
  );
}

function OptionList({
  field,
  options,
  emptyText,
  filters,
  setFilters,
  timesCleared,
  onBack,
}: EditorBodyProps & {
  readonly field: PickedField;
  readonly options: readonly FieldOption[];
  readonly emptyText: string | null;
  readonly onBack: (() => void) | undefined;
}): React.JSX.Element {
  const chosen = chosenIn(field, filters);
  const [query, setQuery] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const isSearchable = options.length > MOST_WITHOUT_SEARCH;

  const title = titleOf(field);
  const shown = ranked(options, ({ label }) => matchRank(label, query));

  return (
    <Command label={`Search ${title}`} shouldFilter={false} className={MENU_CLASS}>
      {isSearchable ? (
        <CommandInput
          ref={input}
          placeholder="Search…"
          value={query}
          onValueChange={setQuery}
          onKeyDown={backOnEmpty(onBack)}
        />
      ) : null}
      <CommandList ref={list} label={title} tabIndex={isSearchable ? -1 : 0} className={LIST_CLASS}>
        {options.length === 0 && emptyText ? (
          <p className="p-3 text-sm text-muted-foreground">{emptyText}</p>
        ) : null}
        {options.length > 0 && shown.length === 0 ? (
          <CommandEmpty>Nothing found</CommandEmpty>
        ) : null}
        {shown.length > 0 ? (
          <CommandGroup>
            {shown.map((option) => (
              <ChoiceRow
                key={option.value}
                {...option}
                id={JSON.stringify(option.value)}
                isOn={chosen.includes(option.value)}
                isOneOfMany
                onToggle={() => setFilters(toggleOption(field, option.value))}
              />
            ))}
          </CommandGroup>
        ) : null}
      </CommandList>
      <StartIn key={timesCleared} part={isSearchable ? input : list} />
    </Command>
  );
}
