import { useRef, useState } from "react";
import type { SearchEntryResult } from "@myakiba/contracts/search/schema";
import { DebouncedInput } from "@/components/debounced-input";
import { StartIn } from "@/components/filters/filter-popup";
import {
  ChoiceRow,
  FilterRow,
  LIST_CLASS,
  MENU_CLASS,
  WITHOUT_CHECK_CLASS,
  backOnEmpty,
} from "@/components/filters/filter-rows";
import type { EditorBodyProps } from "@/components/filters/filter-rows";
import { Loader3Icon } from "@/components/icons/loader-3-icon";
import { Command, CommandEmpty, CommandGroup, CommandList } from "@/components/ui/command";
import { shownMessageOf } from "@/data/api";
import { useRead, useRootedInfiniteRead } from "@/data/client";
import { searches, useCachePickedEntryName } from "@/data/resources/search";
import { useEntryNames } from "@/hooks/use-entry-names";
import { chosenIn, toggleOption } from "@/lib/filter-fields";
import type { ListField } from "@/lib/filter-fields";

export function EntriesEditor({
  field,
  opensOn = "",
  chosenAtOpen,
  filters,
  setFilters,
  timesCleared,
  onBack,
}: EditorBodyProps & {
  readonly field: ListField;
  readonly opensOn?: string;
  readonly chosenAtOpen: readonly string[];
  readonly onBack: (() => void) | undefined;
}): React.JSX.Element {
  const input = useRef<HTMLInputElement>(null);
  const namePicked = useCachePickedEntryName();
  const chosen = chosenIn(field, filters);
  const [search, setSearch] = useState(opensOn);
  const [onTop, setOnTop] = useState(chosenAtOpen);
  const nameOnTop = useEntryNames(onTop);

  const found = useRootedInfiniteRead(searches.entries, search, { enabled: search.length > 0 });
  const entries = found.data?.pages.flatMap((page) => page.entries) ?? [];
  const suggested = useRead(searches.suggestedEntries);
  const mostUsed = suggested.isError
    ? []
    : (suggested.data?.entries ?? []).filter(({ id }) => !onTop.includes(id));

  const goBackOnEmpty = backOnEmpty(onBack);
  const toggle = (entry: SearchEntryResult): void => {
    if (!chosen.includes(entry.id)) namePicked(chosen, entry);
    setFilters(toggleOption(field, entry.id));
  };
  const row = (entry: SearchEntryResult, uses?: number) => (
    <ChoiceRow
      key={entry.id}
      id={entry.id}
      label={entry.name}
      note={entry.category ?? undefined}
      count={uses}
      isOn={chosen.includes(entry.id)}
      isOneOfMany
      onToggle={() => toggle(entry)}
    />
  );

  return (
    <Command label="Search entries" shouldFilter={false} className={MENU_CLASS}>
      <DebouncedInput
        ref={input}
        isCommandInput
        placeholder="Search entries…"
        value={search}
        onChange={(next) => {
          if (next === "") setOnTop(chosen);
          setSearch(next);
        }}
        onKeyDown={(event) => {
          const isOfOlderText = event.currentTarget.value !== search;
          if (event.key === "Enter" && isOfOlderText) event.preventDefault();
          else goBackOnEmpty(event);
        }}
      />
      <CommandList label="Entries" className={LIST_CLASS}>
        {search === "" ? (
          <>
            {onTop.length > 0 ? (
              <CommandGroup>
                {onTop.map((id) => (
                  <ChoiceRow
                    key={id}
                    id={id}
                    label={nameOnTop(id)}
                    isOn={chosen.includes(id)}
                    isOneOfMany
                    onToggle={() => setFilters(toggleOption(field, id))}
                  />
                ))}
              </CommandGroup>
            ) : null}
            {suggested.isPending ? <Waiting text="Loading..." /> : null}
            {!suggested.isPending && mostUsed.length === 0 && onTop.length === 0 ? (
              <p className="px-3 py-6 text-center text-sm text-muted-foreground">
                Type to search for entries
              </p>
            ) : null}
            {mostUsed.length > 0 ? (
              <CommandGroup heading="Most used">
                {mostUsed.map((entry) => row(entry, entry.uses))}
              </CommandGroup>
            ) : null}
          </>
        ) : (
          <>
            {found.isError ? (
              <CommandEmpty>Could not load entries. {shownMessageOf(found.error)}</CommandEmpty>
            ) : null}
            {found.isPending ? <Waiting text="Searching..." /> : null}
            {found.isSuccess && entries.length === 0 ? (
              <CommandEmpty>No entries found.</CommandEmpty>
            ) : null}
            {entries.length > 0 ? (
              <CommandGroup>
                {entries.map((entry) => row(entry))}
                {found.hasNextPage ? (
                  <FilterRow
                    value="load more"
                    onSelect={() => found.fetchNextPage({ cancelRefetch: false })}
                    className={WITHOUT_CHECK_CLASS}
                  >
                    {found.isFetchingNextPage ? "Loading..." : "Load more"}
                  </FilterRow>
                ) : null}
              </CommandGroup>
            ) : null}
          </>
        )}
      </CommandList>
      <StartIn key={timesCleared} part={input} />
    </Command>
  );
}

function Waiting({ text }: { readonly text: string }): React.JSX.Element {
  return (
    <div className="flex items-center justify-center gap-2 px-2 py-6 text-sm text-muted-foreground">
      <Loader3Icon className="size-4 animate-spin" />
      {text}
    </div>
  );
}
