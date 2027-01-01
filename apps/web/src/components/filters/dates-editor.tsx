import { useId, useRef, useState } from "react";
import { StartIn } from "@/components/filters/filter-popup";
import { ChoiceRow, LIST_CLASS, MENU_CLASS } from "@/components/filters/filter-rows";
import type { EditorBodyProps } from "@/components/filters/filter-rows";
import { Command, CommandGroup, CommandList } from "@/components/ui/command";
import { DatePicker } from "@/components/ui/date-picker";
import { FieldError } from "@/components/ui/field";
import { Label } from "@/components/ui/label";
import type { DateRange } from "@/lib/date-presets";
import { isBackwards, isPresetOn, rangeIn, togglePreset, withRange } from "@/lib/filter-fields";
import type { DateField } from "@/lib/filter-fields";
import { titleOf } from "@/lib/filter-search";

export function DatesEditor({
  field,
  today,
  filters,
  setFilters,
}: EditorBodyProps & { readonly field: DateField; readonly today: string }): React.JSX.Element {
  const list = useRef<HTMLDivElement>(null);
  /** A backwards range stays on show until a second pick turns it around. It never filters. */
  const [backwards, setBackwards] = useState<DateRange | null>(null);
  const range = backwards ?? rangeIn(field, filters, today);

  const pick = (picked: DateRange): void => {
    const next = { ...range, ...picked };
    if (isBackwards(next)) {
      setBackwards(next);
      return;
    }
    setBackwards(null);
    setFilters(() => withRange(field, next));
  };

  return (
    <>
      <Command label={titleOf(field)} className={MENU_CLASS}>
        <CommandList ref={list} label={titleOf(field)} tabIndex={0} className={LIST_CLASS}>
          <CommandGroup>
            {field.presets.map((preset) => (
              <ChoiceRow
                key={preset}
                id={preset}
                label={preset}
                isOn={backwards === null && isPresetOn(field, preset, filters, today)}
                onToggle={() => {
                  setBackwards(null);
                  setFilters(togglePreset(field, preset, today));
                }}
              />
            ))}
          </CommandGroup>
        </CommandList>
      </Command>
      <div className="grid shrink-0 grid-cols-[auto_1fr] items-center gap-2 border-t p-3 in-data-[slot=sheet-content]:**:data-[slot=popover-trigger]:h-11">
        <Bound label="From" value={range.start} onPick={(start) => pick({ start })} />
        <Bound label="To" value={range.end} onPick={(end) => pick({ end })} />
        {backwards ? (
          <FieldError className="col-span-2 text-xs">From is after To</FieldError>
        ) : null}
      </div>
      <StartIn part={list} />
    </>
  );
}

function Bound({
  label,
  value,
  onPick,
}: {
  readonly label: string;
  readonly value: string | undefined;
  readonly onPick: (day: string | undefined) => void;
}): React.JSX.Element {
  const id = useId();
  return (
    <>
      <Label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </Label>
      <DatePicker
        id={id}
        placeholder="Any"
        value={value ?? null}
        onChange={(day) => onPick(day ?? undefined)}
      />
    </>
  );
}
