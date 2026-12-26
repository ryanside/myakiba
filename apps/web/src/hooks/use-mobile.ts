import * as React from "react";

/** In pixels, as the sidebar's `min-[768px]:`, since a browser's text size moves Tailwind's `md:`. */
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
