import { SEARCH_MAX_LENGTH } from "@myakiba/contracts/shared/constants";
import type { Ref } from "react";
import { SearchIcon } from "@/components/icons/search-icon";
import { XIcon } from "@/components/icons/x-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useDebouncedText } from "@/hooks/use-debounced-text";
import { useComposedRefs } from "@/lib/compose-refs";
import { cn } from "@/lib/utils";

export function SearchPill({
  value,
  onChange,
  onTextChange,
  className,
  ref,
  ...props
}: {
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onTextChange?: (text: string) => void;
  readonly placeholder: string;
  readonly "aria-label": string;
  readonly className?: string;
  readonly ref?: Ref<HTMLInputElement>;
}): React.JSX.Element {
  const { inputRef, text, changeText, handleBlur } = useDebouncedText({
    value,
    onChange,
    onTextChange,
  });
  const hasText = text !== "";
  return (
    <div className={cn("relative w-full min-w-0", className)}>
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        {...props}
        ref={useComposedRefs(inputRef, ref)}
        maxLength={SEARCH_MAX_LENGTH}
        value={text}
        onChange={(event) => changeText(event.target.value)}
        onBlur={handleBlur}
        className={cn(
          "h-8 rounded-full border-transparent bg-muted ps-9 shadow-none dark:bg-muted",
          hasText ? "pe-8" : "pe-3.5",
        )}
      />
      {hasText && (
        <Button
          variant="ghost"
          size="icon-xs"
          aria-label="Clear search"
          className="absolute end-1 top-1 text-muted-foreground"
          onMouseDown={keepFocusInBox}
          onClick={() => {
            changeText("");
            inputRef.current?.focus();
          }}
        >
          <XIcon aria-hidden="true" />
        </Button>
      )}
    </div>
  );
}

const keepFocusInBox = (event: React.MouseEvent): void => event.preventDefault();
