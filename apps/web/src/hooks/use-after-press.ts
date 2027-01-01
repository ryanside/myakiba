import { useEffect, useRef } from "react";

const CAPTURE = { capture: true } as const;

/**
 * Runs a change now, or once the press under way has clicked what it is on. A press takes the focus
 * before it clicks, so a change made on blur can move the pressed button away from the pointer.
 */
export function useAfterPress(): (change: () => void) => void {
  const isPressed = useRef(false);

  useEffect(() => {
    const listening = new AbortController();
    const options = { ...CAPTURE, signal: listening.signal };
    const press = (): void => {
      isPressed.current = true;
    };
    const release = (): void => {
      isPressed.current = false;
    };
    window.addEventListener("pointerdown", press, options);
    window.addEventListener("pointerup", release, options);
    window.addEventListener("pointercancel", release, options);
    return () => listening.abort();
  }, []);

  return (change) => {
    if (!isPressed.current) {
      change();
      return;
    }
    const waiting = new AbortController();
    const options = { ...CAPTURE, signal: waiting.signal };
    const run = (): void => {
      if (waiting.signal.aborted) return;
      waiting.abort();
      change();
    };
    const runWithoutClick = (): void => {
      setTimeout(run, 0);
    };
    window.addEventListener("click", run, options);
    window.addEventListener("pointerup", runWithoutClick, options);
    window.addEventListener("pointercancel", runWithoutClick, options);
  };
}
