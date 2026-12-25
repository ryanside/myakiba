import { useEffect, useMemo, useRef, useState } from "react";
import type { FocusEvent, InputHTMLAttributes, Ref } from "react";
import { composeRefs } from "@/lib/compose-refs";
import { Input } from "./ui/input";
import { CommandInput } from "./ui/command";

export function DebouncedInput({
  value: initialValue,
  onChange,
  onTextChange,
  debounce = 200,
  isCommandInput = false,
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
  // eslint-disable-next-line react/hook-use-state -- Capture the initial value for uncontrolled input defaults (until 2027-04-16, approved by root, pending operator review)
  const [defaultValue] = useState(initialValue);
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

    // Incoming values can be stale acknowledgements while the user is still typing.
    if (document.activeElement === inputElement) {
      if (pendingLocalAcknowledgementsRef.current.delete(initialValue)) {
        return;
      }

      pendingExternalValueRef.current = initialValue;
      return;
    }

    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.clear();
    if (timeoutRef.current !== null) return;
    if (inputElement.value !== initialValue) {
      inputElement.value = initialValue;
    }
    onTextChangeRef.current?.(initialValue);
  }, [initialValue]);

  useEffect(() => {
    return () => {
      if (timeoutRef.current !== null) {
        window.clearTimeout(timeoutRef.current);
      }
    };
  }, []);

  const reportAndDropExternalValue = (value: string): void => {
    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.add(value);
    onChangeRef.current(value);
  };

  const handleValueChange = (value: string): void => {
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }

    if (value === "") {
      reportAndDropExternalValue(value);
      return;
    }

    timeoutRef.current = window.setTimeout(() => {
      timeoutRef.current = null;
      reportAndDropExternalValue(value);
    }, debounce);
  };

  const handleBlur = (event: FocusEvent<HTMLInputElement>): void => {
    const pendingExternalValue = pendingExternalValueRef.current;
    const isEditPending = timeoutRef.current !== null;

    if (
      pendingExternalValue !== null &&
      !isEditPending &&
      event.currentTarget.value !== pendingExternalValue
    ) {
      event.currentTarget.value = pendingExternalValue;
    }

    pendingExternalValueRef.current = null;
    pendingLocalAcknowledgementsRef.current.clear();
    onTextChangeRef.current?.(event.currentTarget.value);
    props.onBlur?.(event);
  };

  if (isCommandInput) {
    return (
      <CommandInput
        {...props}
        ref={composedRef}
        defaultValue={defaultValue}
        onBlur={handleBlur}
        onValueChange={(value) => {
          onTextChangeRef.current?.(value);
          handleValueChange(value);
        }}
      />
    );
  }

  return (
    <Input
      {...props}
      ref={composedRef}
      defaultValue={defaultValue}
      onBlur={handleBlur}
      onChange={(e) => {
        onTextChangeRef.current?.(e.target.value);
        handleValueChange(e.target.value);
      }}
    />
  );
}
