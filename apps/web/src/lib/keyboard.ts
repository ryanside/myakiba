/** Whether a key pressed on `target` types into it, so the browser keeps its shortcuts there. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }

  if (target.isContentEditable) {
    return true;
  }

  return (
    target.closest(
      "input, textarea, select, [contenteditable='true'], [role='textbox'], [role='combobox']",
    ) !== null
  );
}

/** Apple keyboards name their shortcut key Command, and the rest have Control. */
export const isAppleKeyboard = (): boolean => /mac|iphone|ipad/i.test(navigator.platform);
