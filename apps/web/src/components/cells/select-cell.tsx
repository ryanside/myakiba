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
import type { Saving } from "@/data/client";
import { EmptyValue } from "./empty-value";

interface SelectCellProps<Value extends string> {
  id?: string;
  /** What the cell holds, such as "Status", for the combobox's accessible name. */
  label: string;
  value: Value;
  options: readonly Value[];
  onSubmit: (value: Value) => Saving;
  disabled?: boolean;
  colorMap?: Readonly<Record<string, string>>;
  fitContent?: boolean;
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
  const shownOption = (option: Value) =>
    colorMap ? (
      <span className="flex items-center gap-2">
        <span className={cn("size-1.5 rounded-full", colorMap[option] ?? "bg-muted")} />
        <span>{option}</span>
      </span>
    ) : (
      option
    );

  return (
    <Field className={cn(fitContent && FIT_FIELD)}>
      <Select
        value={value}
        onValueChange={(val: Value | null) => {
          if (val && val !== value) return onSubmit(val);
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
              shown === blank?.value ? (
                <EmptyValue placeholder={blank.placeholder} />
              ) : (
                shownOption(shown)
              )
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {shownOption(option)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
