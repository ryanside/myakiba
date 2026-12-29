import Cancel01Icon from "@hugeicons/core-free-icons/Cancel01Icon";
import { HugeiconsIcon } from "@hugeicons/react";
import { useId, useRef, useState } from "react";
import type { ComponentProps } from "react";
import { Badge } from "@/components/reui/badge";
import { Button } from "@/components/ui/button";
import { SuggestInput } from "@/components/ui/suggest-input";

type ChipsInputProps = Omit<
  ComponentProps<"input">,
  "value" | "defaultValue" | "onChange" | "maxLength"
> & {
  values: readonly string[];
  onValuesChange: (values: string[]) => void;
  suggest: (query: string) => readonly string[];
  noun: string;
  maxValues: number;
  maxLength: number;
  onTextChange?: (text: string) => void;
};

export function withChip(
  values: readonly string[],
  typed: string,
  maxValues: number,
): readonly string[] {
  const value = typed.trim();
  return value === "" || values.includes(value) || values.length >= maxValues
    ? values
    : [...values, value];
}

export function ChipsInput({
  values,
  onValuesChange,
  suggest,
  noun,
  maxValues,
  maxLength,
  disabled,
  onTextChange,
  ...inputProps
}: ChipsInputProps): React.ReactElement {
  const [text, setText] = useState("");
  const changeText = (next: string) => {
    setText(next);
    onTextChange?.(next);
  };
  const limitId = useId();
  const input = useRef<HTMLInputElement>(null);
  const focusFieldBeforeButtonGoes = () => input.current?.focus();
  const full = values.length >= maxValues;
  const suggestions =
    full || text.trim() === ""
      ? []
      : suggest(text).filter(
          (suggestion) => suggestion.length <= maxLength && !values.includes(suggestion),
        );

  const add = (value: string) => {
    const next = withChip(values, value, maxValues);
    if (next !== values) onValuesChange([...next]);
    changeText("");
  };

  let limit: string | null = null;
  if (full) limit = `Up to ${maxValues} ${noun}s. Remove one to add another.`;
  else if (text.length >= maxLength) limit = `Up to ${maxLength} characters in one ${noun}.`;

  return (
    <div className="grid gap-2">
      {values.length > 0 ? (
        <ul className="flex flex-wrap gap-1.5">
          {values.map((value, index) => (
            <li key={`${index}-${value}`}>
              <Badge
                variant="outline"
                className="h-auto min-h-6 max-w-full gap-0.5 pr-0.5 pl-1.5 [--inset:calc(--spacing(0.5)+1px)] [--radius-outer:var(--radius-sm)]"
              >
                <span className="[overflow-wrap:anywhere] whitespace-normal">{value}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  className="rounded-inner"
                  aria-label={`Remove ${noun} ${value}`}
                  disabled={disabled}
                  onClick={() => {
                    focusFieldBeforeButtonGoes();
                    onValuesChange(values.filter((_, other) => other !== index));
                  }}
                >
                  <HugeiconsIcon icon={Cancel01Icon} aria-hidden="true" />
                </Button>
              </Badge>
            </li>
          ))}
        </ul>
      ) : null}
      <SuggestInput
        {...inputProps}
        ref={input}
        aria-describedby={
          [inputProps["aria-describedby"], limit && limitId].filter(Boolean).join(" ") || undefined
        }
        value={text}
        onValueChange={changeText}
        onPick={add}
        suggestions={suggestions}
        maxLength={maxLength}
        disabled={disabled}
        readOnly={full}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            add(text);
          } else if (event.key === "Backspace" && text === "" && values.length > 0) {
            onValuesChange(values.slice(0, -1));
          }
        }}
      />
      {limit ? (
        <p id={limitId} role="status" className="text-xs text-pretty text-muted-foreground">
          {limit}
        </p>
      ) : null}
    </div>
  );
}
