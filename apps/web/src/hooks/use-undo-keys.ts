import { useEffect } from "react";
import { undoNewest } from "@/data/undo";
import { isTypingTarget } from "@/lib/keyboard";

/** Base UI gives a toast the dialog role too, and the keys work from a toast. */
const EDITORS = "[role='dialog']:not([data-slot='toast']), [role='alertdialog'], [role='listbox']";
/** A dropdown's trigger is a button. A text field with suggestions is a combobox too, but an input. */
const CLOSED_DROPDOWN = "button[role='combobox'][aria-expanded='false']";
const MODALS = "[data-slot='dialog-content'], [data-slot='sheet-content']";

function isEditing(target: EventTarget | null): boolean {
  if (document.querySelector(MODALS) !== null) return true;
  if (!(target instanceof Element)) return false;
  if (target.closest(EDITORS) !== null) return true;
  return isTypingTarget(target) && !target.matches(CLOSED_DROPDOWN);
}

/** A Russian or Greek keyboard types its own letter with the Z key. A German one types "y" there. */
function isUndoLetter({ key, code }: KeyboardEvent): boolean {
  return key.toLowerCase() === "z" || (code === "KeyZ" && /^(?!\p{Script=Latin})\p{L}/u.test(key));
}

/**
 * Cmd+Z, or Ctrl+Z, undoes the newest delete, then the one before. In a text field, a dialog or an
 * open cell editor it stays the browser's.
 */
export function useUndoKeys() {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (!isUndoLetter(event) || !(event.metaKey || event.ctrlKey)) return;
      if (event.shiftKey || event.altKey || event.repeat || event.defaultPrevented) return;
      if (isEditing(event.target)) return;
      if (undoNewest()) event.preventDefault();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
