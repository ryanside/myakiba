import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { QUIET_SELECT_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { useMemo } from "react";
import { usePendingValue } from "@/hooks/use-pending-value";
import type { Saving } from "@/data/client";
import { EmptyValue } from "./empty-value";

type ColoredOption<Value extends string> = {
  readonly value: Value;
  readonly label: string;
  readonly color: string;
};

interface SelectCellProps<Value extends string> {
  id?: string;
  /** What the cell holds, such as "Status", for the combobox's accessible name. */
  label: string;
  value: Value;
  options: readonly Value[];
  onSubmit: (value: Value) => Saving;
  disabled?: boolean;
  colorMap?: Readonly<Record<string, string>>;
  /** As wide as its value, not its column. */
  fitContent?: boolean;
  /** The option that means no value, and what the cell shows in its place. */
  blank?: { readonly value: Value; readonly placeholder: string };
}

const FIT_FIELD = "-mx-2 w-fit";

export function SelectCell<Value extends string>({
  id,
  label,
  value,
  options,
  onSubmit,
  disabled = false,
  colorMap,
  fitContent = false,
  blank,
}: SelectCellProps<Value>) {
  const [displayValue, submit] = usePendingValue(value, onSubmit);

  const coloredItems = useMemo(() => {
    if (!colorMap) return null;
    return options.map((option) => ({
      value: option,
      label: option,
      color: colorMap[option] ?? "bg-muted",
    }));
  }, [options, colorMap]);

  if (coloredItems) {
    const currentItem = coloredItems.find((item) => item.value === displayValue);

    return (
      <Field className={cn(fitContent && FIT_FIELD)}>
        <Select
          value={currentItem}
          onValueChange={(item: ColoredOption<Value> | null) => {
            if (item) submit(item.value);
          }}
          disabled={disabled}
          items={coloredItems}
        >
          <SelectTrigger
            id={id}
            className={cn(QUIET_SELECT_TRIGGER_CLASS_NAME, fitContent && "mx-0")}
            aria-label={label}
          >
            <SelectValue>
              {(item: ColoredOption<Value>) => (
                <span className="flex items-center gap-2">
                  <span className={cn("size-1.5 rounded-full", item?.color)} />
                  <span>{item?.label}</span>
                </span>
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {coloredItems.map((item) => (
                <SelectItem key={item.value} value={item}>
                  <span className="flex items-center gap-2">
                    <span className={cn("size-1.5 rounded-full", item.color)} />
                    <span>{item.label}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
    );
  }

  return (
    <Field className={cn(fitContent && FIT_FIELD)}>
      <Select
        value={displayValue}
        onValueChange={(val: Value | null) => {
          if (val) submit(val);
        }}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          className={cn(QUIET_SELECT_TRIGGER_CLASS_NAME, fitContent && "mx-0")}
          aria-label={label}
        >
          <SelectValue>
            {(shown: Value) =>
              shown === blank?.value ? <EmptyValue placeholder={blank.placeholder} /> : shown
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
