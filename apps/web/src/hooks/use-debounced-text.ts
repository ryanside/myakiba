import { useEffect, useRef, useState } from "react";
import type { FocusEvent } from "react";

export const SEARCH_DEBOUNCE_MS = 200;

export function useDebouncedText({
  value,
  onChange,
  debounce = SEARCH_DEBOUNCE_MS,
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly debounce?: number;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [text, setText] = useState(value);
  const onChangeRef = useRef(onChange);
  const pendingLocalAcknowledgementsRef = useRef(new Set<string>());
  const pendingExternalValueRef = useRef<string | null>(null);
  const timeoutRef = useRef<number | null>(null);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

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

  const changeText = (typed: string): void => {
    setText(typed);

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
  };

  return { inputRef, text, changeText, handleBlur };
}
