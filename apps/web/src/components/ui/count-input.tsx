import { useState } from "react";
import type { ComponentProps } from "react";
import { readCount } from "@/lib/count-input";
import { Input } from "./input";

type CountInputProps = Omit<
  ComponentProps<typeof Input>,
  "type" | "min" | "max" | "value" | "onChange"
> & {
  value: number | undefined;
  onValueChange: (count: number | undefined) => void;
};

/** A Count field. It gives no count below 1, but shows a typed 0 until it loses focus. */
export function CountInput({ value, onValueChange, onBlur, ...props }: CountInputProps) {
  const [isZero, setIsZero] = useState(false);
  const shown = isZero ? "0" : String(value ?? "");
  return (
    <Input
      placeholder="1"
      {...props}
      type="number"
      // The browser refuses to submit a value below min, and a shown 0 already counts as 1.
      min={isZero ? 0 : 1}
      max={999}
      value={shown}
      // Refused before it replaces a selection. Putting the count back afterwards would lose that.
      onBeforeInput={(event) => {
        if (/^[-+.,a-z]$/i.test(event.data)) event.preventDefault();
      }}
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
