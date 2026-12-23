import { useCallback, useRef } from "react";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Saving } from "@/data/client";
import { useInlineEdit } from "@/hooks/use-inline-edit";
import { isComposingKey } from "@/lib/composing-key";
import { cn } from "@/lib/utils";
import { CELL_EDITOR_CLASS_NAME, CELL_TRIGGER_CLASS_NAME } from "./cell-trigger";
import { EmptyValue } from "./empty-value";

const PLACEHOLDER = "Add notes";

interface InlineNotesCellProps {
  readonly value: string;
  readonly onSubmit: (value: string) => Saving;
}

/** Enter starts a new line, so leaving the field or Ctrl/Cmd+Enter saves. Escape closes it without saving. */
export function InlineNotesCell({ value, onSubmit }: InlineNotesCellProps): React.JSX.Element {
  const edit = useInlineEdit({
    label: "Notes",
    value,
    onSubmit,
    format: (notes) => notes,
    toDraft: (notes) => notes,
    parse: (draft) => (draft.trim() === "" ? "" : draft),
    placeholder: PLACEHOLDER,
    keepFailedDraft: true,
  });
  // Set when a click or key swaps the text and its editor, so the new one takes focus.
  // Leaving the editor, or a failed save opening it again, moves no focus.
  const takesFocus = useRef(false);
  const focusOnSwap = useCallback((node: HTMLButtonElement | HTMLTextAreaElement | null) => {
    if (!node || !takesFocus.current) return;
    takesFocus.current = false;
    node.focus();
    if (node instanceof HTMLTextAreaElement) {
      node.setSelectionRange(node.value.length, node.value.length);
    }
  }, []);

  if (edit.draft !== null) {
    return (
      <Textarea
        {...edit.editorHandlers}
        ref={focusOnSwap}
        aria-label="Notes"
        value={edit.draft}
        maxLength={WRITE_LIMITS.notes}
        onChange={(event) => edit.setDraft(event.target.value)}
        onKeyDown={async (event) => {
          if (isComposingKey(event)) return;
          if (event.key === "Enter") {
            if (!event.metaKey && !event.ctrlKey) return;
            // Otherwise the same key press clicks the text, which takes focus, and opens it again.
            event.preventDefault();
          }
          if (event.key === "Enter" || event.key === "Escape") takesFocus.current = true;
          await edit.editorHandlers.onKeyDown(event);
        }}
        className={cn(CELL_EDITOR_CLASS_NAME, "h-auto min-h-20 py-1.5 leading-relaxed")}
      />
    );
  }

  return (
    <Button
      ref={focusOnSwap}
      type="button"
      variant="ghost"
      aria-label={edit.triggerLabel}
      onClick={() => {
        takesFocus.current = true;
        edit.handleOpen();
      }}
      className={cn(
        CELL_TRIGGER_CLASS_NAME,
        "h-auto min-h-8 cursor-text justify-start py-1.5 text-left leading-relaxed font-normal whitespace-pre-wrap",
      )}
    >
      <span className="min-w-0 text-pretty wrap-break-word">
        {edit.shownText || <EmptyValue placeholder={PLACEHOLDER} />}
      </span>
    </Button>
  );
}
