import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent, RefObject } from "react";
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
  placeholder?: string;
  keepFailedDraft?: boolean;
  onTyping?: (draft: Draft | null) => void;
}

interface InlineEdit<Draft> {
  shownText: string;
  triggerLabel: string;
  triggerRef: RefObject<HTMLButtonElement | null>;
  isReturningFocus: () => boolean;
  /** What the editor holds, or null while the cell is closed. */
  draft: Draft | null;
  setDraft: (draft: Draft) => void;
  handleOpen: () => void;
  /** Saves `draft` at once, as a picked suggestion does. */
  commit: (draft: Draft) => Promise<void>;
  editorHandlers: {
    onBlur: () => Promise<void>;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => Promise<void>;
  };
}

type OpenEditor<Draft> =
  | { readonly kind: "opened"; readonly on: Draft; readonly draft: Draft }
  | { readonly kind: "failed"; readonly draft: Draft }
  | { readonly kind: "retyped"; readonly draft: Draft };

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
  onTyping,
}: InlineEditOptions<Value, Draft>): InlineEdit<Draft> {
  const [editor, setEditor] = useState<OpenEditor<Draft> | null>(null);
  const liveEditor = useRef<OpenEditor<Draft> | null>(null);
  const changeEditor = (next: OpenEditor<Draft> | null) => {
    liveEditor.current = next;
    setEditor(next);
  };
  const closeEditor = () => {
    changeEditor(null);
    onTyping?.(null);
  };
  const submissions = useRef(0);
  const shownText = format(value);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const returningFocus = useRef(false);
  const isEditing = editor !== null;

  useEffect(() => {
    if (isEditing || disabled || !returningFocus.current) return;
    if (document.activeElement === document.body) triggerRef.current?.focus();
    returningFocus.current = false;
  }, [isEditing, disabled]);

  const save = async (current: Draft): Promise<void> => {
    if (liveEditor.current === null) return;
    closeEditor();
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
      const draft = liveEditor.current?.draft ?? failed;
      changeEditor({ kind: draft === failed ? "failed" : "retyped", draft });
    }
  };

  const saveTyped = async (): Promise<void> => {
    const current = liveEditor.current;
    if (current === null) return;
    if (current.kind === "opened" && Object.is(parse(current.draft), parse(current.on))) {
      closeEditor();
      return;
    }
    await save(current.draft);
  };

  return {
    shownText,
    triggerLabel: editLabel(shownText || placeholder, label),
    triggerRef,
    isReturningFocus: () => returningFocus.current,
    draft: editor?.draft ?? null,
    setDraft: (draft) => {
      const current = liveEditor.current;
      changeEditor(current?.kind === "opened" ? { ...current, draft } : { kind: "retyped", draft });
      onTyping?.(draft);
    },
    handleOpen: () => {
      const on = toDraft(value);
      changeEditor({ kind: "opened", on, draft: on });
    },
    commit: (current) => {
      returningFocus.current = true;
      return runSubmit(() => save(current));
    },
    editorHandlers: {
      onBlur: async () => {
        if (!disabled && liveEditor.current?.kind !== "failed") await runSubmit(saveTyped);
      },
      onKeyDown: async (event) => {
        if (isComposingKey(event)) return;
        if (event.key === "Enter") {
          // Focus is on the trigger by the key's next event, which would click it open again.
          event.preventDefault();
          returningFocus.current = true;
          await runSubmit(saveTyped);
        } else if (event.key === "Escape") {
          // The action bar clears the selection on an Escape that nothing else took.
          event.preventDefault();
          returningFocus.current = true;
          closeEditor();
        }
      },
    },
  };
}

export { editLabel, useInlineEdit };
