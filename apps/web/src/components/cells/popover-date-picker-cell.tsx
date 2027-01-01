import type { ReactElement } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { parseLocalDateOnly } from "@myakiba/utils/date-only";
import { formatDateOnlyForDisplay } from "@/lib/date-display";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { editLabel } from "@/hooks/use-inline-edit";
import type { Saving } from "@/data/client";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";
import { useCellPopover } from "./use-cell-popover";

interface PopoverDatePickerCellProps {
  label?: string;
  value: string | null;
  dateFormat?: DateFormat;
  onSubmit: (newValue: string | null) => Saving;
  disabled?: boolean;
  trigger?: ReactElement;
  triggerClassName?: string;
  placeholder?: string;
}

export function PopoverDatePickerCell({
  label,
  value,
  dateFormat = "MM/DD/YYYY",
  onSubmit,
  disabled = false,
  trigger,
  triggerClassName,
  placeholder,
}: PopoverDatePickerCellProps) {
  const { isOpen, setIsOpen, ignoredWhileFadingOut } = useCellPopover();
  const dateValue = value ? parseLocalDateOnly(value) : undefined;

  const pick = ignoredWhileFadingOut(async (picked: string | null) => {
    setIsOpen(false);
    if (picked !== value) await onSubmit(picked);
  });

  const shownText = value ? formatDateOnlyForDisplay(value, dateFormat) : "";

  const defaultTrigger = (
    <Button
      variant="ghost"
      data-empty={!dateValue}
      aria-label={label && editLabel(shownText || placeholder || "Empty", label)}
      className={cn(
        CELL_TRIGGER_CLASS_NAME,
        "justify-start text-foreground tabular-nums",
        triggerClassName,
      )}
      disabled={disabled}
    >
      {shownText || <EmptyValue placeholder={placeholder} />}
    </Button>
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger render={trigger ?? defaultTrigger} />
      <PopoverContent aria-label={label ?? "Choose a date"} className="w-auto p-0" align="start">
        <Calendar
          selected={dateValue}
          onSelect={(day) => pick(format(day, "yyyy-MM-dd"))}
          onClear={() => pick(null)}
          canClear={Boolean(dateValue)}
          defaultMonth={dateValue ?? new Date()}
        />
      </PopoverContent>
    </Popover>
  );
}
