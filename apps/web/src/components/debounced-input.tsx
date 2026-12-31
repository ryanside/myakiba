import { SEARCH_MAX_LENGTH } from "@myakiba/contracts/shared/constants";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, InputHTMLAttributes, Ref } from "react";
import { composeRefs } from "@/lib/compose-refs";
import { Input } from "./ui/input";
import { CommandInput } from "./ui/command";

export const SEARCH_DEBOUNCE_MS = 200;

export function DebouncedInput({
  value,
  onChange,
  onTextChange,
  debounce = SEARCH_DEBOUNCE_MS,
  isCommandInput = false,
  maxLength = SEARCH_MAX_LENGTH,
  ref,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  onTextChange?: (text: string) => void;
  debounce?: number;
  isCommandInput?: boolean;
  ref?: Ref<HTMLInputElement>;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange">) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const composedRef = useMemo(() => composeRefs(inputRef, ref), [ref]);
  const [text, setText] = useState(value);
  const onChangeRef = useRef(onChange);
  const onTextChangeRef = useRef(onTextChange);
  const pendingLocalAcknowledgementsRef = useRef(new Set<string>());
  const pendingExternalValueRef = useRef<string | null>(null);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
    onTextChangeRef.current = onTextChange;
  }, [onChange, onTextChange]);

  useEffect(() => {
    const inputElement = inputRef.current;

    if (!inputElement) return;

    if (document.activeElement === inputElement) {
      if (pendingLocalAcknowledgementsRef.current.delete(value)) {
        return;
      }

      pendingExternalValueRef.current = value;
      return;
    }

    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.clear();
    if (timeoutRef.current !== null) return;
    setText(value);
    onTextChangeRef.current?.(value);
  }, [value]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const reportAndDropExternalValue = (typed: string): void => {
    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.add(typed);
    onChangeRef.current(typed);
  };

  const handleTextChange = (typed: string): void => {
    setText(typed);
    onTextChangeRef.current?.(typed);

    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (typed === "") {
      reportAndDropExternalValue(typed);
      return;
    }

    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      reportAndDropExternalValue(typed);
    }, debounce);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    const pendingExternalValue = pendingExternalValueRef.current;
    const isEditPending = timeoutRef.current !== null;
    const shown =
      pendingExternalValue !== null && !isEditPending
        ? pendingExternalValue
        : event.currentTarget.value;

    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.clear();
    setText(shown);
    onTextChangeRef.current?.(shown);
    props.onBlur?.(event);
  };

  if (isCommandInput) {
    return (
      <CommandInput
        {...props}
        ref={composedRef}
        maxLength={maxLength}
        value={text}
        onBlur={handleBlur}
        onValueChange={handleTextChange}
      />
    );
  }

  return (
    <Input
      {...props}
      ref={composedRef}
      maxLength={maxLength}
      value={text}
      onBlur={handleBlur}
      onChange={(event) => handleTextChange(event.target.value)}
    />
  );
}
