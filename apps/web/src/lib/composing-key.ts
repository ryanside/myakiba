import type { KeyboardEvent as ReactKeyboardEvent } from "react";

/**
 * Whether a key belongs to an input method, such as the Enter that confirms Japanese text. Safari
 * sends that Enter once composing has ended, and marks it only with key code 229.
 */
export function isComposingKey(event: ReactKeyboardEvent | KeyboardEvent): boolean {
  const { isComposing } = "nativeEvent" in event ? event.nativeEvent : event;
  return isComposing || event.keyCode === 229;
}
