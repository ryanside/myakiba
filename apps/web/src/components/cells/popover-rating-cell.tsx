import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Rating } from "../ui/rating";
import { editLabel } from "@/hooks/use-inline-edit";
import type { Saving } from "@/data/client";
import { cn } from "@/lib/utils";
import { CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";
import { useCellPopover } from "./use-cell-popover";

interface PopoverRatingCellProps {
  label?: string;
  value: string;
  onSubmit: (newValue: string) => Saving;
  disabled?: boolean;
  placeholder?: string;
}

export function PopoverRatingCell({
  label,
  value,
  onSubmit,
  disabled = false,
  placeholder,
}: PopoverRatingCellProps) {
  const { isOpen, setIsOpen, ignoredWhileFadingOut } = useCellPopover();
  const shownText = Number(value) === 0 ? "" : value;

  const handleSubmit = ignoredWhileFadingOut(async (newValue: string) => {
    if (Number(newValue) !== Number(value)) await onSubmit(newValue);
  });

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger
        render={
          <Button
            variant="ghost"
            aria-label={label && editLabel(shownText || placeholder || "Empty", label)}
            className={cn(CELL_TRIGGER_CLASS_NAME, "justify-start text-foreground")}
            disabled={disabled}
          >
            {shownText || <EmptyValue placeholder={placeholder} />}
          </Button>
        }
      />
      <PopoverContent>
        <div className="grid gap-2">
          <Label htmlFor="score">Score</Label>
          <Rating
            rating={Number(value) || 0}
            onRatingChange={(nextRating) => handleSubmit(nextRating.toFixed(1))}
          />
        </div>
      </PopoverContent>
    </Popover>
  );
}
