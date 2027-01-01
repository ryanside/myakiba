import { CalendarIcon } from "@/components/icons/calendar-icon";
import { format } from "date-fns";
import { useId, useState } from "react";
import { parseLocalDateOnly } from "@myakiba/utils/date-only";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

interface DatePickerProps {
  id?: string;
  value?: string | null;
  onChange?: (value: string | null) => void;
  placeholder?: string;
}

export function DatePicker({ id, value, onChange, placeholder = "Pick a date" }: DatePickerProps) {
  const dateValue = value ? parseLocalDateOnly(value) : undefined;
  const valueId = useId();
  const isNamedByOuterLabel = Boolean(id);

  const [isOpen, setIsOpen] = useState(false);

  const pick = (picked: string | null): void => {
    setIsOpen(false);
    if (picked !== (value || null)) onChange?.(picked);
  };

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            id={id}
            variant="outline"
            data-empty={!dateValue}
            className="data-[empty=true]:text-muted-foreground press-none w-full min-w-0 justify-start overflow-hidden text-left font-normal"
            aria-describedby={isNamedByOuterLabel ? valueId : undefined}
          >
            <CalendarIcon data-icon="inline-start" className="shrink-0" />
            {dateValue && <span className="sr-only">{placeholder}, </span>}
            <span
              id={valueId}
              className="min-w-0 flex-1 truncate"
              title={dateValue ? format(dateValue, "PPP") : undefined}
            >
              {dateValue ? format(dateValue, "PP") : placeholder}
            </span>
          </Button>
        }
      />
      <PopoverContent aria-label="Choose a date" className="w-auto p-0" align="start">
        <Calendar
          defaultMonth={dateValue}
          selected={dateValue}
          onSelect={(day) => pick(format(day, "yyyy-MM-dd"))}
          onClear={() => pick(null)}
          canClear={Boolean(dateValue)}
          autoFocus
        />
      </PopoverContent>
    </Popover>
  );
}
