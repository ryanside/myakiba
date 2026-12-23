import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useEntryNames } from "@/hooks/use-entry-names";
import { useUserPreferences } from "@/hooks/use-user-preferences";
import { activeChips } from "@/lib/filter-chips";
import type { ActiveChip, ChipFilters, ClearedFilters } from "@/lib/filter-chips";

/** One chip per filter that narrows the page. A click on a chip removes its filter. */
export function FilterChips({
  filters,
  onRemove,
}: {
  readonly filters: ChipFilters;
  readonly onRemove: (cleared: ClearedFilters) => void;
}): React.JSX.Element | null {
  const { currency, locale, dateFormat } = useUserPreferences();
  const entryName = useEntryNames(filters.entries);
  const chips = activeChips(filters, { currency, locale, dateFormat, entryName });
  if (chips.length === 0) return null;

  return (
    <div
      role="group"
      aria-label="Active filters"
      className="flex min-w-0 basis-full flex-wrap gap-1.5"
    >
      {chips.map((chip) => (
        <Chip
          key={chip.keys[0]}
          text={chip.text}
          onRemove={() => onRemove(Object.fromEntries(chip.keys.map((key) => [key, undefined])))}
        />
      ))}
    </div>
  );
}

function Chip({
  text,
  onRemove,
}: {
  readonly text: ActiveChip["text"];
  readonly onRemove: () => void;
}): React.JSX.Element {
  const textRef = useRef<HTMLSpanElement>(null);
  return (
    <Tooltip
      onOpenChange={(open, details) => {
        const shown = textRef.current;
        if (open && shown && shown.scrollWidth <= shown.clientWidth) details.cancel();
      }}
    >
      <TooltipTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            className="max-w-full min-w-0"
            aria-label={`Remove filter ${text}`}
            onClick={(event) => {
              // Focus moves before the chip goes, so the keyboard keeps its place.
              const { nextElementSibling, previousElementSibling } = event.currentTarget;
              const neighbor =
                nextElementSibling ??
                previousElementSibling ??
                document.querySelector("[data-filters-trigger]");
              if (neighbor instanceof HTMLElement) neighbor.focus();
              onRemove();
            }}
          />
        }
      >
        <span ref={textRef} className="max-w-72 min-w-0 truncate">
          {text}
        </span>
        <HugeiconsIcon icon={Cancel01Icon} data-icon="inline-end" aria-hidden="true" />
      </TooltipTrigger>
      <TooltipContent>{text}</TooltipContent>
    </Tooltip>
  );
}
