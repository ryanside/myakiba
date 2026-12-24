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

export const isAppleKeyboard = (): boolean => /mac|iphone|ipad/i.test(navigator.platform);
