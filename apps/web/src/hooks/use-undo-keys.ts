import { useEffect } from "react";
import { undoNewest } from "@/data/undo";
import { isTypingTarget } from "@/lib/keyboard";

/** Base UI gives a toast the dialog role too, and the keys work from a toast. */
const EDITORS = "[role='dialog']:not([data-slot='toast']), [role='alertdialog'], [role='listbox']";
const MODALS = "[data-slot='dialog-content'], [data-slot='sheet-content']";

function isEditing(target: EventTarget | null): boolean {
  if (isTypingTarget(target) || document.querySelector(MODALS) !== null) return true;
  return target instanceof Element && target.closest(EDITORS) !== null;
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
