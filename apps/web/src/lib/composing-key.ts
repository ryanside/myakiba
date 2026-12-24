import type { KeyboardEvent } from "react";

/**
 * Whether a key belongs to an input method, such as the Enter that confirms Japanese text. Safari
 * sends that Enter once composing has ended, and marks it only with key code 229.
 */
export function isComposingKey(event: KeyboardEvent): boolean {
  return event.nativeEvent.isComposing || event.keyCode === 229;
}
