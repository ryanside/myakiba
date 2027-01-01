import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import type { ReactNode } from "react";
import { Field } from "@/components/ui/field";
import { cn } from "@/lib/utils";
import { QUIET_SELECT_TRIGGER_CLASS_NAME } from "./cell-trigger";
import type { Saving } from "@/data/client";
import { EmptyValue } from "./empty-value";

interface SelectCellProps<Value extends string> {
  id?: string;
  label: string;
  value: Value;
  options: readonly Value[];
  onSubmit: (value: Value) => Saving;
  disabled?: boolean;
  renderOption?: (option: Value) => ReactNode;
  fitContent?: boolean;
  blank?: { readonly value: Value; readonly placeholder: string };
  align?: "start" | "end";
}

const FIT_FIELD = "-mx-2 w-fit";
const optionText = (option: string) => option;

export function SelectCell<Value extends string>({
  id,
  label,
  value,
  options,
  onSubmit,
  disabled = false,
  renderOption = optionText,
  fitContent = false,
  blank,
  align = "start",
}: SelectCellProps<Value>) {
  return (
    <Field className={cn(fitContent && FIT_FIELD, align === "end" && "items-end *:w-auto")}>
      <Select
        value={value}
        onValueChange={(val: Value | null) => {
          if (val && val !== value) return onSubmit(val);
        }}
        disabled={disabled}
      >
        <SelectTrigger
          id={id}
          className={cn(
            QUIET_SELECT_TRIGGER_CLASS_NAME,
            fitContent && "mx-0",
            align === "end" && "[&>svg]:order-first",
          )}
          aria-label={label}
        >
          <SelectValue>
            {(shown: Value) =>
              shown === blank?.value ? (
                <EmptyValue placeholder={blank.placeholder} />
              ) : (
                renderOption(shown)
              )
            }
          </SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {options.map((option) => (
              <SelectItem key={option} value={option}>
                {renderOption(option)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </Field>
  );
}
