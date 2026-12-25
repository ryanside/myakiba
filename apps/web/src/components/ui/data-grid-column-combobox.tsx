import { HugeiconsIcon } from "@hugeicons/react";
import DragDropVerticalIcon from "@hugeicons/core-free-icons/DragDropVerticalIcon";
import Tick02Icon from "@hugeicons/core-free-icons/Tick02Icon";
import { useId, useState } from "react";
import type { ReactElement } from "react";
import type { Table } from "@tanstack/react-table";
import { cn } from "@/lib/utils";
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
import { columnTitle } from "@/components/reui/data-grid/data-grid";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DataGridColumnComboboxProps<TData> {
  table: Table<TData>;
  trigger?: ReactElement;
}

export function DataGridColumnCombobox<TData>({
  table,
  trigger,
}: DataGridColumnComboboxProps<TData>): React.ReactElement {
  const listboxId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const columns = table
    .getAllColumns()
    .filter((column) => column.accessorFn !== undefined && column.getCanHide());

  const defaultTrigger = (
    <Button
      variant="outline"
      role="combobox"
      aria-controls={listboxId}
      aria-expanded={isOpen}
      className="justify-between"
    >
      <HugeiconsIcon icon={DragDropVerticalIcon} data-icon="inline-start" />
      <ControlLabel className={TOOLBAR_LABEL_CLASS}>Columns</ControlLabel>
    </Button>
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      {trigger ? (
        <PopoverTrigger render={trigger} />
      ) : (
        <ControlTooltip label="Columns">
          <PopoverTrigger render={defaultTrigger} />
        </ControlTooltip>
      )}
      <PopoverContent className="w-[200px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search columns..." />
          <CommandList id={listboxId}>
            <CommandEmpty>No column found.</CommandEmpty>
            <CommandGroup>
              {columns.map((column) => {
                const isVisible = column.getIsVisible();

                return (
                  <CommandItem
                    key={column.id}
                    value={column.id}
                    keywords={[columnTitle(column)]}
                    onSelect={() => {
                      column.toggleVisibility(!isVisible);
                    }}
                    className="capitalize"
                  >
                    <HugeiconsIcon
                      icon={Tick02Icon}
                      className={cn(
                        "mr-2 size-4 text-primary",
                        isVisible ? "opacity-100" : "opacity-0",
                      )}
                    />
                    {columnTitle(column)}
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
