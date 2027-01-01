import { useEffect, useRef } from "react";

const CAPTURE = { capture: true } as const;

/** A tap moves the focus and clicks only after the finger is up. */
const TAP_CLICK_MS = 400;

/**
 * Runs a change now, or once the press under way has clicked what it is on. A press takes the focus
 * before it clicks, so a change made on blur can move the pressed button away from the pointer.
 */
export function useAfterPress(): (change: () => void) => void {
  const waiting = useRef<(() => void)[] | null>(null);

  useEffect(() => {
    const startPress = (): void => {
      const changes: (() => void)[] = [];
      waiting.current = changes;
      const press = new AbortController();
      const options = { ...CAPTURE, signal: press.signal };
      const endPress = (): void => {
        if (press.signal.aborted) return;
        press.abort();
        if (waiting.current === changes) waiting.current = null;
        for (const change of changes) change();
      };
      window.addEventListener("click", endPress, options);
      window.addEventListener("pointercancel", endPress, options);
      window.addEventListener(
        "pointerup",
        ({ pointerType }) => {
          setTimeout(endPress, pointerType === "mouse" ? 0 : TAP_CLICK_MS);
        },
        options,
      );
    };
    window.addEventListener("pointerdown", startPress, CAPTURE);
    return () => window.removeEventListener("pointerdown", startPress, CAPTURE);
  }, []);

  return (change) => {
    if (waiting.current) waiting.current.push(change);
    else change();
  };
}
