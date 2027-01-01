import { SEARCH_MAX_LENGTH } from "@myakiba/contracts/shared/constants";
import type { InputHTMLAttributes, Ref } from "react";
import { useDebouncedText } from "@/hooks/use-debounced-text";
import { useComposedRefs } from "@/lib/compose-refs";
import { Input } from "./ui/input";
import { CommandInput } from "./ui/command";

export function DebouncedInput({
  value,
  onChange,
  onTextChange,
  onBlur,
  debounce,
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
  const { inputRef, text, changeText, handleBlur } = useDebouncedText({
    value,
    onChange,
    onTextChange,
    debounce,
  });
  const input = {
    ...props,
    ref: useComposedRefs(inputRef, ref),
    maxLength,
    value: text,
    onBlur: (event: React.FocusEvent<HTMLInputElement>) => {
      handleBlur(event);
      onBlur?.(event);
    },
  };

  if (isCommandInput) return <CommandInput {...input} onValueChange={changeText} />;
  return <Input {...input} onChange={(event) => changeText(event.target.value)} />;
}
