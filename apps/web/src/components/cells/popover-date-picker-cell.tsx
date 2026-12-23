import type { ReactElement } from "react";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { parseDateOnly } from "@myakiba/utils/date-only";
import { formatDateOnlyForDisplay } from "@/lib/date-display";
import type { DateFormat } from "@myakiba/contracts/shared/types";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { editLabel } from "@/hooks/use-inline-edit";
import { usePendingValue } from "@/hooks/use-pending-value";
import type { Saving } from "@/data/client";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";

interface PopoverDatePickerCellProps {
  /** What the cell holds, such as "Order Date", for the trigger's accessible name. */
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
  const [isOpen, setIsOpen] = useState(false);
  const [displayValue, submit] = usePendingValue(value, onSubmit);
  const dateValue = displayValue ? parseDateOnly(displayValue) : undefined;

  const handleSelect = async (date: Date | undefined): Promise<void> => {
    setIsOpen(false);
    await submit(date ? format(date, "yyyy-MM-dd") : null);
  };

  const shownText = displayValue ? formatDateOnlyForDisplay(displayValue, dateFormat) : "";

  const defaultTrigger = (
    <Button
      variant="ghost"
      data-empty={!dateValue}
      aria-label={label && editLabel(shownText || placeholder || "Empty", label)}
      className={cn(CELL_TRIGGER_CLASS_NAME, "justify-start text-foreground", triggerClassName)}
      disabled={disabled}
    >
      {shownText || <EmptyValue placeholder={placeholder} />}
    </Button>
  );

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger render={trigger ?? defaultTrigger} />
      {isOpen && (
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={dateValue}
            onSelect={handleSelect}
            defaultMonth={dateValue ?? new Date()}
            captionLayout="dropdown"
          />
        </PopoverContent>
      )}
    </Popover>
  );
}
