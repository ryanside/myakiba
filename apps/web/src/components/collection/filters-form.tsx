import { HugeiconsIcon } from "@hugeicons/react";
import { releasePriceCurrency } from "@/lib/filter-chips";
import { moneyDraft, optionalMinorUnits } from "@/lib/money-input";
import { MoneyField } from "@/components/money-field";
import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import Loading03Icon from "@hugeicons/core-free-icons/Loading03Icon";
import {
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DraftDialog } from "@/components/draft-dialog";
import { useForm } from "@tanstack/react-form";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { FieldContent, FieldDescription, TitledField } from "@/components/ui/field";
import { CheckboxMenuField, DateRangeField } from "@/components/filter-fields";
import { VocabularyFilterField } from "@/components/vocabulary-fields";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/reui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import type { CollectionFilters } from "@myakiba/contracts/collection/schema";
import type { SearchEntryResult } from "@myakiba/contracts/search/schema";
import { useRead, useRootedInfiniteRead } from "@/data/client";
import { useEntryNames } from "@/hooks/use-entry-names";
import { searches } from "@/data/resources/search";
import { DebouncedInput } from "@/components/debounced-input";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  SHIPPING_METHODS,
  CONDITIONS,
  CURRENCIES,
  CATEGORIES,
} from "@myakiba/contracts/shared/constants";
import type { Currency } from "@myakiba/contracts/shared/types";
import { getCategoryColor } from "@/lib/category-colors";
import { formSubmitHandler } from "@/lib/form-submit";
import { shownMessageOf } from "@/data/api";
import { DisclosureIcon } from "@/lib/icons";

interface FiltersFormProps {
  renderTrigger: ReactElement;
  currentFilters?: CollectionFilters;
  onApplyFilters: (filters: CollectionFilters) => void;
  currency: Currency;
}

export default function FiltersForm({
  renderTrigger,
  onApplyFilters,
  ...draftProps
}: FiltersFormProps): React.JSX.Element {
  const [pickedNames, setPickedNames] = useState<ReadonlyMap<string, string>>(new Map());

  return (
    <DraftDialog trigger={renderTrigger} className="sm:max-w-lg! px-0">
      {(close) => (
        <FiltersDraft
          {...draftProps}
          pickedNames={pickedNames}
          onPickEntry={({ id, name }) => setPickedNames((names) => new Map(names).set(id, name))}
          onApplyFilters={(filters) => {
            onApplyFilters(filters);
            close();
          }}
        />
      )}
    </DraftDialog>
  );
}

function FiltersDraft({
  currentFilters,
  onApplyFilters,
  currency,
  pickedNames,
  onPickEntry,
}: Omit<FiltersFormProps, "renderTrigger"> & {
  readonly pickedNames: ReadonlyMap<string, string>;
  readonly onPickEntry: (entry: SearchEntryResult) => void;
}): React.JSX.Element {
  const appliedEntryName = useEntryNames(currentFilters?.entries);
  const entryNameOf = (id: string) => pickedNames.get(id) ?? appliedEntryName(id);
  const entriesListId = useId();
  const [entriesPopoverOpen, setEntriesPopoverOpen] = useState(false);

  const openingReleaseCurrency = releasePriceCurrency(currentFilters?.relCurrency) ?? currency;
  const form = useForm({
    defaultValues: {
      paidMin:
        currentFilters?.paidMin === undefined ? "" : moneyDraft(currentFilters.paidMin, currency),
      paidMax:
        currentFilters?.paidMax === undefined ? "" : moneyDraft(currentFilters.paidMax, currency),
      shop: currentFilters?.shop ?? [],
      payDateStart: currentFilters?.payDateStart ?? "",
      payDateEnd: currentFilters?.payDateEnd ?? "",
      shipDateStart: currentFilters?.shipDateStart ?? "",
      shipDateEnd: currentFilters?.shipDateEnd ?? "",
      colDateStart: currentFilters?.colDateStart ?? "",
      colDateEnd: currentFilters?.colDateEnd ?? "",
      shipMethod: currentFilters?.shipMethod ?? [],
      relDateStart: currentFilters?.relDateStart ?? "",
      relDateEnd: currentFilters?.relDateEnd ?? "",
      relPriceMin:
        currentFilters?.relPriceMin === undefined
          ? ""
          : moneyDraft(currentFilters.relPriceMin, openingReleaseCurrency),
      relPriceMax:
        currentFilters?.relPriceMax === undefined
          ? ""
          : moneyDraft(currentFilters.relPriceMax, openingReleaseCurrency),
      relCurrency: currentFilters?.relCurrency ?? [],
      category: currentFilters?.category ?? [],
      entries: currentFilters?.entries ?? [],
      scale: currentFilters?.scale ?? [],
      tags: currentFilters?.tags ?? [],
      condition: currentFilters?.condition ?? [],
    },
    onSubmit: async ({ value }) => {
      const filters: CollectionFilters = {
        paidMin: optionalMinorUnits(value.paidMin),
        paidMax: optionalMinorUnits(value.paidMax),
        shop: value.shop && value.shop.length > 0 ? value.shop : undefined,
        payDateStart: value.payDateStart || undefined,
        payDateEnd: value.payDateEnd || undefined,
        shipDateStart: value.shipDateStart || undefined,
        shipDateEnd: value.shipDateEnd || undefined,
        colDateStart: value.colDateStart || undefined,
        colDateEnd: value.colDateEnd || undefined,
        shipMethod: value.shipMethod && value.shipMethod.length > 0 ? value.shipMethod : undefined,
        relDateStart: value.relDateStart || undefined,
        relDateEnd: value.relDateEnd || undefined,
        relPriceMin: optionalMinorUnits(value.relPriceMin),
        relPriceMax: optionalMinorUnits(value.relPriceMax),
        relCurrency:
          value.relCurrency && value.relCurrency.length > 0 ? value.relCurrency : undefined,
        category: value.category && value.category.length > 0 ? value.category : undefined,
        entries: value.entries && value.entries.length > 0 ? value.entries : undefined,
        scale: value.scale && value.scale.length > 0 ? value.scale : undefined,
        tags: value.tags && value.tags.length > 0 ? value.tags : undefined,
        condition: value.condition && value.condition.length > 0 ? value.condition : undefined,
      };

      onApplyFilters(filters);
    },
  });

  const [entrySearch, setEntrySearch] = useState("");

  const {
    data: entryPages,
    isPending: isEntriesPending,
    isFetchingNextPage: isFetchingMoreEntries,
    hasNextPage: hasMoreEntries,
    fetchNextPage: fetchMoreEntries,
    error: entriesError,
    isError: isEntriesError,
  } = useRootedInfiniteRead(searches.entries, entrySearch, {
    enabled: entrySearch.length > 0,
  });

  const entries = entryPages?.pages.flatMap((page) => page.entries) ?? [];

  const {
    data: suggested,
    isPending: isSuggestedPending,
    isError: isSuggestedError,
  } = useRead(searches.suggestedEntries, undefined, { enabled: entriesPopoverOpen });
  // After a failed refetch the cached counts may no longer match the Collection, so offer none.
  const suggestedEntries = isSuggestedError ? [] : (suggested?.entries ?? []);

  /** The chosen entries after picking or unpicking `entry`, keeping a picked entry's name for its badge. */
  const toggleEntry = (chosen: readonly string[], entry: SearchEntryResult): string[] => {
    if (chosen.includes(entry.id)) return chosen.filter((id) => id !== entry.id);
    onPickEntry(entry);
    return [...chosen, entry.id];
  };

  return (
    <form onSubmit={formSubmitHandler(form)}>
      <DialogHeader className="pb-4 px-4">
        <DialogTitle>Filters</DialogTitle>
        <DialogDescription>Apply filters to narrow down your collection</DialogDescription>
      </DialogHeader>

      <ScrollArea className="overflow-auto max-h-[60vh] pb-4 w-full">
        <div className="grid gap-4 px-4">
          <CheckboxMenuField
            form={form}
            name="shipMethod"
            title="Shipping Method"
            placeholder="Select shipping method"
            options={SHIPPING_METHODS}
            scrolls
          />

          <CheckboxMenuField
            form={form}
            name="condition"
            title="Condition"
            placeholder="Select condition"
            options={CONDITIONS}
          />

          <CheckboxMenuField
            form={form}
            name="category"
            title="Category"
            placeholder="Select category"
            options={CATEGORIES}
            colorOf={getCategoryColor}
            scrolls
          />

          <TitledField title="Paid Price Range">
            <div className="grid grid-cols-2 gap-2">
              <MoneyField form={form} name="paidMin" currency={currency} placeholder="Min" />
              <MoneyField form={form} name="paidMax" currency={currency} placeholder="Max" />
            </div>
          </TitledField>

          <form.Field
            name="entries"
            children={(field) => (
              <TitledField title="Entries" className="gap-2">
                <FieldDescription>e.g., Companies, Characters, Artists</FieldDescription>
                <FieldContent>
                  <div className="flex flex-wrap gap-1.5">
                    {field.state.value?.map((entryId) => (
                      <Badge
                        key={entryId}
                        variant="outline"
                        className="flex h-auto max-w-full items-center gap-0.5 py-px pr-0 [overflow-wrap:anywhere] whitespace-normal"
                      >
                        {entryNameOf(entryId)}
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${entryNameOf(entryId)}`}
                          onClick={() => {
                            field.handleChange(
                              (field.state.value || []).filter((id) => id !== entryId),
                            );
                          }}
                          className="-my-2 hover:text-red-500 hover:bg-transparent!"
                        >
                          <HugeiconsIcon icon={Cancel01Icon} />
                        </Button>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Popover open={entriesPopoverOpen} onOpenChange={setEntriesPopoverOpen}>
                      <PopoverTrigger
                        render={
                          <Button
                            variant="outline"
                            role="combobox"
                            aria-controls={entriesListId}
                            aria-expanded={entriesPopoverOpen}
                            className="press-none w-full justify-between"
                          >
                            Select entries...
                            <HugeiconsIcon
                              icon={DisclosureIcon}
                              data-icon="inline-end"
                              className="shrink-0 opacity-50"
                            />
                          </Button>
                        }
                      />

                      <PopoverContent className="w-(--anchor-width) p-0">
                        <Command shouldFilter={false}>
                          <DebouncedInput
                            value={entrySearch}
                            onChange={(value) => setEntrySearch(value)}
                            placeholder="Search entries..."
                            isCommandInput
                          />
                          <CommandList id={entriesListId}>
                            {entrySearch.length === 0 && isSuggestedPending && (
                              <div className="flex items-center justify-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                                <HugeiconsIcon
                                  icon={Loading03Icon}
                                  className="size-4 animate-spin"
                                />
                                Loading...
                              </div>
                            )}
                            {entrySearch.length === 0 &&
                              !isSuggestedPending &&
                              suggestedEntries.length === 0 && (
                                <div className="px-3 py-6 text-center text-sm text-muted-foreground">
                                  Type to search for entries
                                </div>
                              )}
                            {entrySearch.length === 0 && suggestedEntries.length > 0 && (
                              <CommandGroup heading="Most used">
                                {suggestedEntries.map((entry) => (
                                  <EntryOption
                                    key={entry.id}
                                    entry={entry}
                                    uses={entry.uses}
                                    selected={field.state.value.includes(entry.id)}
                                    onToggle={() =>
                                      field.handleChange(toggleEntry(field.state.value, entry))
                                    }
                                  />
                                ))}
                              </CommandGroup>
                            )}
                            {entrySearch.length > 0 && isEntriesError && (
                              <CommandEmpty>
                                Could not load entries. {shownMessageOf(entriesError)}
                              </CommandEmpty>
                            )}
                            {entrySearch.length > 0 && isEntriesPending && !isEntriesError && (
                              <div className="flex items-center justify-center gap-2 px-2 py-6 text-sm text-muted-foreground">
                                <HugeiconsIcon
                                  icon={Loading03Icon}
                                  className="size-4 animate-spin"
                                />
                                Searching...
                              </div>
                            )}
                            {entrySearch.length > 0 &&
                              entries.length === 0 &&
                              !isEntriesPending &&
                              !isEntriesError && <CommandEmpty>No entries found.</CommandEmpty>}
                            {entries.length > 0 && (
                              <>
                                <CommandGroup>
                                  {entries.map((entry) => (
                                    <EntryOption
                                      key={entry.id}
                                      entry={entry}
                                      selected={field.state.value.includes(entry.id)}
                                      onToggle={() =>
                                        field.handleChange(toggleEntry(field.state.value, entry))
                                      }
                                    />
                                  ))}
                                </CommandGroup>
                                {hasMoreEntries && (
                                  <div className="px-2 pb-2">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="sm"
                                      className="w-full justify-center text-xs"
                                      onClick={() => fetchMoreEntries()}
                                      disabled={isFetchingMoreEntries}
                                    >
                                      {isFetchingMoreEntries ? (
                                        <>
                                          <HugeiconsIcon
                                            icon={Loading03Icon}
                                            data-icon="inline-start"
                                            className="animate-spin"
                                          />
                                          Loading...
                                        </>
                                      ) : (
                                        "Load more"
                                      )}
                                    </Button>
                                  </div>
                                )}
                              </>
                            )}
                          </CommandList>
                        </Command>
                      </PopoverContent>
                    </Popover>
                  </div>
                </FieldContent>
              </TitledField>
            )}
          />

          <form.Field
            name="shop"
            children={(field) => (
              <TitledField title="Shop" className="gap-2">
                <FieldContent>
                  <VocabularyFilterField
                    filter="collectionShops"
                    value={field.state.value ?? []}
                    onValueChange={field.handleChange}
                  />
                </FieldContent>
              </TitledField>
            )}
          />

          <form.Field
            name="scale"
            children={(field) => (
              <TitledField title="Scale" className="gap-2">
                <FieldContent>
                  <VocabularyFilterField
                    filter="collectionScales"
                    value={field.state.value ?? []}
                    onValueChange={field.handleChange}
                  />
                </FieldContent>
              </TitledField>
            )}
          />

          <form.Field
            name="tags"
            children={(field) => (
              <TitledField title="Tags" className="gap-2">
                <FieldContent>
                  <VocabularyFilterField
                    filter="collectionTags"
                    value={field.state.value ?? []}
                    onValueChange={field.handleChange}
                  />
                </FieldContent>
              </TitledField>
            )}
          />

          <div className="space-y-4">
            <DateRangeField form={form} title="Payment Date" from="payDateStart" to="payDateEnd" />

            <DateRangeField
              form={form}
              title="Shipping Date"
              from="shipDateStart"
              to="shipDateEnd"
            />

            <DateRangeField
              form={form}
              title="Collection Date"
              from="colDateStart"
              to="colDateEnd"
            />

            <DateRangeField form={form} title="Release Date" from="relDateStart" to="relDateEnd" />
          </div>

          <TitledField title="Release Price Range">
            <form.Subscribe selector={(state) => releasePriceCurrency(state.values.relCurrency)}>
              {(releaseCurrency) => {
                const amount = {
                  form,
                  currency: releaseCurrency ?? currency,
                  showsCurrency: releaseCurrency !== undefined,
                };
                return (
                  <div className="grid grid-cols-2 gap-2">
                    <MoneyField {...amount} name="relPriceMin" placeholder="Min" />
                    <MoneyField {...amount} name="relPriceMax" placeholder="Max" />
                  </div>
                );
              }}
            </form.Subscribe>
          </TitledField>

          <CheckboxMenuField
            form={form}
            name="relCurrency"
            title="Release Price Currency"
            placeholder="Select currency"
            options={CURRENCIES}
            scrolls
          />
        </div>
      </ScrollArea>

      <DialogFooter className="px-4! mx-0">
        <form.Subscribe
          selector={(state) => [state.canSubmit, state.isSubmitting]}
          children={([, isSubmitting]) => (
            <>
              <DialogClose render={<Button type="button" variant="outline" />}>Cancel</DialogClose>
              <Button type="submit" disabled={isSubmitting}>
                Apply Filters
              </Button>
            </>
          )}
        />
      </DialogFooter>
    </form>
  );
}

type EntryOptionProps = {
  readonly entry: SearchEntryResult;
  /** How many Collection Items link to the entry, shown beside a suggestion. */
  readonly uses?: number;
  readonly selected: boolean;
  readonly onToggle: () => void;
};

function EntryOption({ entry, uses, selected, onToggle }: EntryOptionProps): React.JSX.Element {
  return (
    <CommandItem value={entry.id} data-checked={selected} onSelect={onToggle}>
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{entry.name}</span>
        {entry.category && <span className="text-xs text-muted-foreground">{entry.category}</span>}
      </span>
      {uses !== undefined && (
        <span className="text-xs text-muted-foreground tabular-nums">{uses}</span>
      )}
    </CommandItem>
  );
}
