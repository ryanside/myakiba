import { useState } from "react";
import type { ComponentProps, KeyboardEvent } from "react";
import { readCount } from "@/lib/count-input";
import { Input } from "./input";

type CountInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "min" | "max" | "value" | "onChange"
> & {
  value: number | undefined;
  onValueChange: (count: number | undefined) => void;
};

function refuseNonDigitBeforeItLands(event: KeyboardEvent) {
  if (/^\P{Nd}$/u.test(event.key)) event.preventDefault();
}

export function CountInput({ value, onValueChange, onBlur, ...props }: CountInputProps) {
  const [isZero, setIsZero] = useState(false);
  const shown = isZero ? "0" : String(value ?? "");
  const lowestSubmittable = isZero ? 0 : 1;
  return (
    <Input
      placeholder="1"
      {...props}
      type="number"
      min={lowestSubmittable}
      max={999}
      value={shown}
      onKeyPress={refuseNonDigitBeforeItLands}
      onBlur={(event) => {
        setIsZero(false);
        onBlur?.(event);
      }}
      onChange={(event) => {
        const { validity, value: text } = event.target;
        // A browser shows text that is not a number but reads it as empty, which would save 1.
        if (validity.badInput) {
          event.target.value = shown;
          return;
        }
        setIsZero(text !== "" && Number(text) === 0);
        onValueChange(readCount(text));
      }}
    />
  );
}
