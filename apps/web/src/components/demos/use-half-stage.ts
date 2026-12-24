import { useSyncExternalStore } from "react";

/** From here a demo that shares its row with its words has a tile wider than a phone. */
const HALF = "(width >= 1280px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(HALF);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

/** The compact design's size: a phone's, or a wider one for half a row, which shows more at a smaller scale. */
export function useHalfStage(phone: { readonly width: number; readonly height: number }) {
  const half = useSyncExternalStore(
    subscribe,
    () => window.matchMedia(HALF).matches,
    () => false,
  );
  return {
    half,
    compact: half ? { below: 760, width: 440, height: 350 } : { below: 560, ...phone },
  };
}
