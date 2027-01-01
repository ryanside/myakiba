import type { ComponentProps, KeyboardEvent, MouseEvent } from "react";
import { CheckIcon } from "@/components/icons/check-icon";
import { CommandItem } from "@/components/ui/command";
import { Skeleton } from "@/components/ui/skeleton";
import type { ChipFilters } from "@/lib/filter-chips";
import type { SetFilters } from "@/lib/filter-fields";
import { cn } from "@/lib/utils";

export type EditorBodyProps = {
  readonly filters: ChipFilters;
  readonly setFilters: SetFilters;
  /** How often Clear was pressed. Each press puts the focus back where the editor starts. */
  readonly clears: number;
};

/** Backspace with nothing left to delete goes back. A key held down to empty the search does not. */
export const backOnEmpty =
  (onBack: (() => void) | undefined) =>
  (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Backspace" && !event.repeat && event.currentTarget.value === "") onBack?.();
  };

export const MENU_CLASS =
  "h-auto min-h-0 in-data-[slot=sheet-content]:flex-1 in-data-[slot=sheet-content]:**:data-[slot=input-group]:h-11!";

export const LIST_CLASS =
  "max-h-80 min-h-0 in-data-[slot=sheet-content]:max-h-none in-data-[slot=sheet-content]:flex-1";

const ROW_CLASS =
  "in-data-[slot=sheet-content]:min-h-11 pointer-coarse:data-selected:not-active:bg-transparent pointer-coarse:data-selected:not-active:inset-ring-0";

export const WITHOUT_CHECK_CLASS = "*:last:hidden";

/** A press keeps the focus where it is, so typing goes on in the search. */
const keepFocus = (event: MouseEvent): void => event.preventDefault();

export function FilterRow({ className, ...props }: ComponentProps<typeof CommandItem>) {
  return <CommandItem className={cn(ROW_CLASS, className)} onMouseDown={keepFocus} {...props} />;
}

type ChoiceRowProps = {
  readonly id: string;
  readonly label: string;
  readonly group?: string;
  readonly note?: string;
  readonly count?: number;
  readonly color?: string;
  readonly isOn: boolean;
  readonly isOneOfMany?: boolean;
  readonly onToggle: () => void;
};

export function ChoiceRow({
  id,
  label,
  group,
  note,
  count,
  color,
  isOn,
  isOneOfMany = false,
  onToggle,
}: ChoiceRowProps): React.JSX.Element {
  return (
    <FilterRow
      value={id}
      data-checked={isOn}
      aria-checked={isOn}
      onSelect={onToggle}
      className={cn(isOneOfMany && WITHOUT_CHECK_CLASS)}
    >
      {isOneOfMany ? (
        <span
          aria-hidden="true"
          className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input text-primary-foreground group-data-[checked=true]/command-item:border-primary group-data-[checked=true]/command-item:bg-primary dark:bg-input/30 dark:group-data-[checked=true]/command-item:bg-primary"
        >
          <CheckIcon className="size-3.5 opacity-0 group-data-[checked=true]/command-item:opacity-100" />
        </span>
      ) : null}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate" title={label}>
          {group ? <span className="text-muted-foreground">{group}: </span> : null}
          <span style={{ color }}>{label}</span>
        </span>
        {note ? <span className="text-xs text-muted-foreground">{note}</span> : null}
      </span>
      {count === undefined ? null : (
        <span className="text-xs text-muted-foreground tabular-nums">{count}</span>
      )}
    </FilterRow>
  );
}

export function RowsLoading(): React.JSX.Element {
  return (
    <div className="flex flex-col gap-3 p-3" aria-hidden>
      <Skeleton className="h-4 w-24" />
      <Skeleton className="h-4 w-32" />
      <Skeleton className="h-4 w-20" />
    </div>
  );
}
