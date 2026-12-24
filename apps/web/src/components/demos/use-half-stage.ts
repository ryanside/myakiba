import { useSyncExternalStore } from "react";

const HALF = "(width >= 1280px)";

function subscribe(onChange: () => void) {
  const media = window.matchMedia(HALF);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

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
