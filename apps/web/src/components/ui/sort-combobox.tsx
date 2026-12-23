import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { ControlLabel, ControlTooltip } from "@/components/ui/control-tooltip";
import { TOOLBAR_LABEL_CLASS } from "@/components/ui/data-toolbar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { SortAscendingIcon, SortDescendingIcon, UnsortedIcon } from "@/lib/icons";

export type SortableColumn = {
  id: string;
  label: string;
};

interface SortComboboxProps {
  columns: SortableColumn[];
  currentSort?: {
    columnId: string;
    direction: "asc" | "desc";
  } | null;
  onSortChange: (columnId: string | null, direction: "asc" | "desc" | null) => void;
  trigger?: ReactElement;
  size?: "sm";
  /** The order rows have when no column sorts them, for a list that has a name for it. */
  unsorted?: {
    readonly label: string;
    /** Says what keeps rows from being dragged in it, such as another sort. */
    readonly note: string | null;
  };
}

export function SortCombobox({
  columns,
  currentSort,
  onSortChange,
  trigger,
  size,
  unsorted,
}: SortComboboxProps): React.ReactElement {
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);

  const handleSort = (columnId: string | null): void => {
    if (columnId === null) {
      onSortChange(null, null);
      return;
    }

    if (!currentSort || currentSort.columnId !== columnId) {
      onSortChange(columnId, "asc");
    } else if (currentSort.direction === "asc") {
      onSortChange(columnId, "desc");
    } else {
      onSortChange(null, null);
    }
  };

  const getSortIcon = (columnId: string): React.ReactElement | null => {
    if (currentSort?.columnId !== columnId) return null;

    return currentSort.direction === "desc" ? (
      <HugeiconsIcon icon={SortDescendingIcon} className="ml-auto size-4 text-primary" />
    ) : (
      <HugeiconsIcon icon={SortAscendingIcon} className="ml-auto size-4 text-primary" />
    );
  };

  const getSortButtonIcon = (): React.ReactElement => {
    if (!currentSort) {
      return <HugeiconsIcon icon={UnsortedIcon} data-icon="inline-start" />;
    }
    return currentSort.direction === "desc" ? (
      <HugeiconsIcon icon={SortDescendingIcon} data-icon="inline-start" />
    ) : (
      <HugeiconsIcon icon={SortAscendingIcon} data-icon="inline-start" />
    );
  };

  const currentColumnName = currentSort
    ? columns.find((col) => col.id === currentSort.columnId)?.label || currentSort.columnId
    : null;

  const unsortedTooltip = unsorted ? `Sorted by ${unsorted.label}` : "Sort";
  const sortTooltip =
    currentSort && currentColumnName
      ? `Sorted by ${currentColumnName}, ${currentSort.direction === "asc" ? "ascending" : "descending"}`
      : unsortedTooltip;

  const defaultTrigger = (
    <Button
      variant="outline"
      size={size}
      role="combobox"
      aria-label={sortTooltip}
      aria-controls={listboxId}
      aria-expanded={isOpen}
      className="justify-between"
    >
      {getSortButtonIcon()}
      <ControlLabel className={TOOLBAR_LABEL_CLASS}>
        {currentColumnName || unsorted?.label || "Sort"}
      </ControlLabel>
    </Button>
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {trigger ? (
        <PopoverTrigger render={trigger} />
      ) : (
        <ControlTooltip label={sortTooltip}>
          <PopoverTrigger render={defaultTrigger} />
        </ControlTooltip>
      )}
      <PopoverContent className="w-[200px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search columns..." />
          {unsorted?.note ? (
            <p className="border-b px-3 py-2 text-xs text-pretty text-muted-foreground">
              {unsorted.note}
            </p>
          ) : null}
          <CommandList id={listboxId}>
            <CommandEmpty>No column found.</CommandEmpty>
            <CommandGroup>
              {unsorted ? (
                <CommandItem
                  value={unsorted.label}
                  data-checked={currentSort === null || currentSort === undefined}
                  onSelect={() => handleSort(null)}
                >
                  {unsorted.label}
                </CommandItem>
              ) : null}
              {columns.map((column) => {
                return (
                  <CommandItem
                    key={column.id}
                    value={column.id}
                    onSelect={() => handleSort(column.id)}
                    className="capitalize *:last:hidden"
                  >
                    {column.label}
                    {getSortIcon(column.id)}
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
