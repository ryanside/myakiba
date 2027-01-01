import { useRef, useState } from "react";
import type { ComponentProps, PointerEvent, Ref } from "react";
import { FilterEditor } from "@/components/filters/filter-editor";
import { FilterPopup, filtersButton } from "@/components/filters/filter-popup";
import { XIcon } from "@/components/icons/x-icon";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useFilterFormats } from "@/hooks/use-filter-formats";
import { activeChips } from "@/lib/filter-chips";
import type { ActiveChip, ChipFilters, FilterKey, Formats } from "@/lib/filter-chips";
import { chosenIn, clearedOf, idOf } from "@/lib/filter-fields";
import type { FilterField, PageFilters, SetFilters } from "@/lib/filter-fields";
import { titleOf } from "@/lib/filter-search";

type PageProps = {
  readonly page: PageFilters;
  readonly filters: ChipFilters;
  readonly setFilters: SetFilters;
  readonly total: number | undefined;
};

export function FilterChips(props: PageProps): React.JSX.Element | null {
  const { page, filters, setFilters } = props;
  const formats = useFilterFormats(page, filters);
  const [edited, setEdited] = useState<FilterKey | null>(null);
  const chips = activeChips(
    page.withoutPills(filters),
    formats,
    edited === null ? undefined : { key: edited, filters },
  );
  if (chips.length === 0) return null;

  const fields = page.fieldGroups.flat();
  return (
    <div
      role="group"
      aria-label="Active filters"
      className="flex min-w-0 basis-full flex-wrap gap-1.5"
    >
      {chips.map((chip) => {
        const field = fields.find((candidate) => chip.keys.includes(idOf(candidate)));
        const remove = () => {
          setEdited(null);
          setFilters((current) => page.withoutChip(current, clearedOf(chip.keys)));
        };
        if (!field) return <RemoveOnlyChip key={chip.keys[0]} text={chip.text} onRemove={remove} />;
        const id = idOf(field);
        return (
          <EditableChip
            key={id}
            {...props}
            chip={chip}
            field={field}
            formats={formats}
            onOpen={() => setEdited(id)}
            onClosed={() => setEdited((current) => (current === id ? null : current))}
            onRemove={remove}
          />
        );
      })}
    </div>
  );
}

/** The press closes an open editor, whose typed amount can widen the chip and move this button away. */
const keepPress = ({ currentTarget, pointerId }: PointerEvent): void =>
  currentTarget.setPointerCapture(pointerId);

const handsFocusOnWhenRemoved = (chip: HTMLElement | null) => () => {
  if (chip?.contains(document.activeElement)) filtersButton()?.focus();
};

function EditableChip({
  page,
  filters,
  setFilters,
  total,
  chip: { text },
  field,
  formats,
  onOpen,
  onClosed,
  onRemove,
}: PageProps & {
  readonly chip: ActiveChip;
  readonly field: FilterField;
  readonly formats: Formats;
  readonly onOpen: () => void;
  readonly onClosed: () => void;
  readonly onRemove: () => void;
}): React.JSX.Element {
  const [open, setOpen] = useState(false);
  const [chosenAtOpen, setChosenAtOpen] = useState<readonly string[]>([]);
  return (
    <div ref={handsFocusOnWhenRemoved} className="flex max-w-full min-w-0">
      <FilterPopup
        trigger={
          <ChipButton
            text={text}
            aria-label={`Edit filter ${text}`}
            className="press-none rounded-r-none pr-1 focus-visible:z-10"
          />
        }
        label={titleOf(field)}
        open={open}
        onOpenChange={(next) => {
          if (next) {
            setChosenAtOpen(chosenIn(field, filters));
            onOpen();
          }
          setOpen(next);
        }}
        onClosed={onClosed}
        noun={page.noun}
        total={total}
      >
        <FilterEditor
          field={field}
          filters={filters}
          formats={formats}
          setFilters={setFilters}
          chosenAtOpen={chosenAtOpen}
        />
      </FilterPopup>
      <Button
        variant="secondary"
        size="sm"
        className="press-none rounded-l-none pr-2.5 pl-1 focus-visible:z-10"
        onPointerDown={keepPress}
        {...removes(text, onRemove)}
      >
        <XIcon aria-hidden="true" />
      </Button>
    </div>
  );
}

function RemoveOnlyChip({
  text,
  onRemove,
}: {
  readonly text: string;
  readonly onRemove: () => void;
}): React.JSX.Element {
  return (
    <ChipButton text={text} className="max-w-full" {...removes(text, onRemove)}>
      <XIcon data-icon="inline-end" aria-hidden="true" />
    </ChipButton>
  );
}

function ChipButton({
  text,
  children,
  ref,
  className,
  ...props
}: Omit<ComponentProps<typeof TooltipTrigger>, "render" | "className"> & {
  readonly text: string;
  readonly className: string;
  readonly ref?: Ref<HTMLButtonElement>;
}): React.JSX.Element {
  const textRef = useRef<HTMLSpanElement>(null);
  return (
    <Tooltip
      onOpenChange={(open, details) => {
        const shown = textRef.current;
        if (open && shown && shown.scrollWidth <= shown.clientWidth) details.cancel();
      }}
    >
      <TooltipTrigger
        {...props}
        ref={ref}
        render={<Button variant="secondary" size="sm" className={`min-w-0 ${className}`} />}
      >
        <span ref={textRef} className="max-w-72 min-w-0 truncate">
          {text}
        </span>
        {children}
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}

const removes = (text: string, onRemove: () => void) => ({
  "aria-label": `Remove filter ${text}`,
  "data-removes-filter": "",
  onClick: ({ currentTarget }: { readonly currentTarget: HTMLElement }) => {
    const group = currentTarget.closest("[role=group]");
    const buttons = [...(group?.querySelectorAll<HTMLElement>("[data-removes-filter]") ?? [])];
    const at = buttons.indexOf(currentTarget);
    (buttons[at + 1] ?? buttons[at - 1] ?? filtersButton())?.focus();
    onRemove();
  },
});
