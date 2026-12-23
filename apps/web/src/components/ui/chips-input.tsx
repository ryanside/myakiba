import { Cancel01Icon } from "@hugeicons/core-free-icons";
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
  /** Names one value in each chip's remove button, as in "Remove tag Favorite". */
  noun: string;
  maxValues: number;
  maxLength: number;
  /** Called with the text not yet added as a chip, each time it changes. */
  onTextChange?: (text: string) => void;
};

/** Adds a typed value, trimmed. A blank or repeated one, or one past the limit, adds nothing. */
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

/**
 * Chips for a list of values, with a field that suggests more. Enter adds the typed value as
 * typed, picking a suggestion adds the suggestion, and Backspace in an empty field removes the last.
 */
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
  const full = values.length >= maxValues;
  // An empty field suggests nothing, so the list never reopens over the buttons below after an add.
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
            // Older Collection Items can repeat a tag, so each chip is its own entry.
            <li key={`${index}-${value}`}>
              <Badge variant="outline" className="h-auto min-h-6 max-w-full gap-0.5 pr-0.5 pl-1.5">
                <span className="[overflow-wrap:anywhere] whitespace-normal">{value}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={`Remove ${noun} ${value}`}
                  disabled={disabled}
                  onClick={() => {
                    // Focus moves before the button goes, so a dialog never takes it.
                    input.current?.focus();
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
        // Read-only, not disabled, at the limit, so removing a chip can still focus the field.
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
