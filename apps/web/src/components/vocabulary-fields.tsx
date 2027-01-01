import type { ComponentProps } from "react";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { InlineTextCell } from "@/components/cells/inline-text-cell";
import { ChipsInput } from "@/components/ui/chips-input";
import { SuggestInput } from "@/components/ui/suggest-input";
import { useRead } from "@/data/client";
import { vocabulary } from "@/data/resources/vocabulary";
import { rankTerms } from "@/lib/vocabulary-suggestions";

export const MAX_TAGS = 20;
const MAX_TAG_LENGTH = 50;

export const SAVED_TAG_LIMITS = {
  maxValues: WRITE_LIMITS.tags,
  maxLength: WRITE_LIMITS.tag,
} as const;

const NO_SUGGESTIONS = () => [];

function useSuggestions(kind: "shops" | "tags"): (query: string) => readonly string[] {
  const { data } = useRead(vocabulary);
  return data ? (query) => rankTerms(data[kind], query) : NO_SUGGESTIONS;
}

type ShopInputProps = Omit<ComponentProps<"input">, "value" | "defaultValue" | "onChange"> & {
  value: string;
  onValueChange: (value: string) => void;
};

export function ShopInput({ value, onValueChange, ...props }: ShopInputProps) {
  const suggest = useSuggestions("shops");
  return (
    <SuggestInput
      {...props}
      value={value}
      onValueChange={onValueChange}
      suggestions={suggest(value)}
    />
  );
}

type InlineShopCellProps = Omit<ComponentProps<typeof InlineTextCell>, "label" | "suggest">;

export function InlineShopCell(props: InlineShopCellProps) {
  const suggest = useSuggestions("shops");
  return <InlineTextCell label="Shop" suggest={suggest} {...props} />;
}

type TagsInputProps = Omit<
  ComponentProps<typeof ChipsInput>,
  "suggest" | "noun" | "maxValues" | "maxLength"
> & {
  readonly limits?: { readonly maxValues: number; readonly maxLength: number };
};

const TIGHTER_TAG_LIMITS = { maxValues: MAX_TAGS, maxLength: MAX_TAG_LENGTH };

export function TagsInput({ limits = TIGHTER_TAG_LIMITS, ...props }: TagsInputProps) {
  const suggest = useSuggestions("tags");
  return <ChipsInput {...props} {...limits} noun="tag" suggest={suggest} />;
}
