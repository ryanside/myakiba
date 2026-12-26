import * as React from "react";

/** Tailwind's `max-md`, so a page switches at the same width as its CSS, fractions included. */
const MOBILE = "(width < 768px)";

function subscribeToMobileBreakpoint(onStoreChange: () => void): () => void {
  const mediaQuery = window.matchMedia(MOBILE);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getMobileSnapshot(): boolean {
  return window.matchMedia(MOBILE).matches;
}

export function useIsMobile() {
  return React.useSyncExternalStore(subscribeToMobileBreakpoint, getMobileSnapshot, () => false);
}
