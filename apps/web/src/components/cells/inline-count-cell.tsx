import { readCount } from "@/lib/count-input";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { useInlineEdit } from "@/hooks/use-inline-edit";
import type { Saving } from "@/data/client";
import { cn } from "@/lib/utils";
import { CELL_EDITOR_CLASS_NAME, CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";

interface InlineCountCellProps {
  /** What the cell holds, such as "Count", for its accessible name. */
  label: string;
  value: number;
  onSubmit: (newValue: number) => Saving;
  disabled?: boolean;
}

export function InlineCountCell({
  label,
  value,
  onSubmit,
  disabled = false,
}: InlineCountCellProps) {
  const { triggerRef, ...edit } = useInlineEdit({
    label,
    value,
    onSubmit,
    disabled,
    format: String,
    toDraft: String,
    parse: (draft) => readCount(draft) ?? 1,
  });

  const { draft } = edit;
  if (draft !== null) {
    return (
      <div className="grid">
        <Input
          {...edit.editorHandlers}
          id="count"
          name="count"
          aria-label={label}
          autoFocus
          className={CELL_EDITOR_CLASS_NAME}
          value={draft}
          type="number"
          min="1"
          max="999"
          onChange={(e) => {
            // A browser shows text that is not a number but reads it as empty, which would save 1.
            if (e.target.validity.badInput) e.target.value = draft;
            else edit.setDraft(String(readCount(e.target.value) ?? ""));
          }}
          placeholder="1"
        />
      </div>
    );
  }

  return (
    <Button
      ref={triggerRef}
      onClick={edit.handleOpen}
      className={cn(CELL_TRIGGER_CLASS_NAME, "h-8 justify-start text-foreground")}
      variant="ghost"
      disabled={disabled}
      aria-label={edit.triggerLabel}
    >
      {edit.shownText}
    </Button>
  );
}
