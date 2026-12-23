import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { toast } from "@/components/ui/toast";
import type { Saving } from "@/data/client";
import { isComposingKey } from "@/lib/composing-key";
import { runSubmit } from "@/lib/form-submit";

interface InlineEditOptions<Value, Draft extends string | number> {
  /** What the cell holds, such as "Shop", for the trigger's accessible name. */
  label: string;
  value: Value;
  onSubmit: (value: Value) => Saving;
  /** The text the trigger shows. An empty string reads as Empty. */
  format: (value: Value) => string;
  toDraft: (value: Value) => Draft;
  /** The value a draft saves, or null when it saves nothing. */
  parse: (draft: Draft) => Value | null;
  /** Runs only on a changed value. A string is the error to show instead of saving. */
  validate?: (value: Value) => true | string;
  disabled?: boolean;
  /** What a blank cell shows, such as "Add shop". */
  placeholder?: string;
  /**
   * Opens the editor again on the last draft saved when its save failed, so long text is not lost.
   * It stays open until it is typed in, saved with Enter or dropped with Escape.
   */
  keepFailedDraft?: boolean;
}

interface InlineEdit<Draft> {
  shownText: string;
  triggerLabel: string;
  /** Goes on the trigger, which takes focus back when Enter, Escape or a picked suggestion closes the editor. */
  triggerRef: (trigger: HTMLButtonElement | null) => void;
  /** Whether focus on the trigger is that return, so a trigger that opens on focus stays closed. */
  isReturningFocus: () => boolean;
  /** What the editor holds, or null while the cell is closed. */
  draft: Draft | null;
  setDraft: (draft: Draft) => void;
  handleOpen: () => void;
  /** Saves `draft` at once, as a picked suggestion does. */
  commit: (draft: Draft) => Promise<void>;
  /** Enter or leaving the editor saves what was typed since it opened. Escape closes it without saving. */
  editorHandlers: {
    onBlur: () => Promise<void>;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => Promise<void>;
  };
}

function editLabel(shownText: string, label: string): string {
  return `${shownText}, edit ${label}`;
}

function useInlineEdit<Value, Draft extends string | number>({
  label,
  value,
  onSubmit,
  format,
  toDraft,
  parse,
  validate,
  disabled = false,
  placeholder = "Empty",
  keepFailedDraft = false,
}: InlineEditOptions<Value, Draft>): InlineEdit<Draft> {
  const [draft, setDraft] = useState<Draft | null>(null);
  const liveDraft = useRef<Draft | null>(null);
  const changeDraft = (next: Draft | null) => {
    liveDraft.current = next;
    setDraft(next);
  };
  /** What the editor opened on, or null for a failed draft. The live value can change while it is open. */
  const opening = useRef<Draft | null>(null);
  /** The editor holds a failed draft nobody has typed in since, so leaving it saves nothing. */
  const holdsFailedDraft = useRef(false);
  const submissions = useRef(0);
  const shownText = format(value);
  const trigger = useRef<HTMLButtonElement | null>(null);
  const triggerRef = useCallback((node: HTMLButtonElement | null) => {
    trigger.current = node;
  }, []);
  const returningFocus = useRef(false);
  const isEditing = draft !== null;

  // A save can disable the trigger for a moment, so this waits. By then focus may have moved on.
  useEffect(() => {
    if (isEditing || disabled || !returningFocus.current) return;
    if (document.activeElement === document.body) trigger.current?.focus();
    returningFocus.current = false;
  }, [isEditing, disabled]);

  const save = async (current: Draft): Promise<void> => {
    if (liveDraft.current === null) return;
    changeDraft(null);
    const next = parse(current);
    if (next === null || Object.is(next, value)) return;
    const validation = validate?.(next) ?? true;
    if (validation !== true) {
      toast.add({ type: "error", title: validation });
      return;
    }
    submissions.current += 1;
    const submission = submissions.current;
    const saved = await onSubmit(next);
    if (keepFailedDraft && saved.isErr() && submission === submissions.current) {
      const failed = toDraft(next);
      if (liveDraft.current === null) changeDraft(failed);
      holdsFailedDraft.current = liveDraft.current === failed;
      opening.current = null;
    }
  };

  const saveTyped = async (): Promise<void> => {
    const current = liveDraft.current;
    if (current === null) return;
    if (opening.current !== null && Object.is(parse(current), parse(opening.current))) {
      changeDraft(null);
      return;
    }
    await save(current);
  };

  return {
    shownText,
    triggerLabel: editLabel(shownText || placeholder, label),
    triggerRef,
    isReturningFocus: () => returningFocus.current,
    draft,
    setDraft: (typed) => {
      holdsFailedDraft.current = false;
      changeDraft(typed);
    },
    handleOpen: () => {
      holdsFailedDraft.current = false;
      opening.current = toDraft(value);
      changeDraft(opening.current);
    },
    commit: (current) => {
      returningFocus.current = true;
      return runSubmit(() => save(current));
    },
    editorHandlers: {
      onBlur: async () => {
        if (!disabled && !holdsFailedDraft.current) await runSubmit(saveTyped);
      },
      onKeyDown: async (event) => {
        if (isComposingKey(event)) return;
        if (event.key === "Enter") {
          // Focus is on the trigger by the key's next event, which would click it open again.
          event.preventDefault();
          returningFocus.current = true;
          await runSubmit(saveTyped);
        } else if (event.key === "Escape") {
          returningFocus.current = true;
          changeDraft(null);
        }
      },
    },
  };
}

export { editLabel, useInlineEdit };
