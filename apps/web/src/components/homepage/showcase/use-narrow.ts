import { useSyncExternalStore } from "react";

/** Below this the page is one column, and the shelf slides under the words instead of beside them. */
const NARROW = "(width < 1024px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(NARROW);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

export function useNarrow(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(NARROW).matches,
    () => false,
  );
}
