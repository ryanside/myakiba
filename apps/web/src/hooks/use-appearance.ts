import { readLocalStorage, useLocalStorage } from "@/hooks/use-local-storage";
import type { StoredSchema } from "@/hooks/use-local-storage";
import { useMediaQuery } from "@/hooks/use-media-query";

const PAGE_BACKGROUNDS_KEY = "appearance:pageBackgrounds";
const REDUCE_MOTION_KEY = "appearance:reduceMotion";
const DEVICE_REDUCES_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

const flag: StoredSchema<boolean> = {
  safeParse: (value) =>
    value === true || value === false ? { success: true, data: value } : { success: false },
};

export function usePageBackgrounds() {
  return useLocalStorage(PAGE_BACKGROUNDS_KEY, true, flag);
}

export function pageBackgroundsEnabled(): boolean {
  return readLocalStorage(PAGE_BACKGROUNDS_KEY, true, flag);
}

interface MotionPreference {
  /** The device setting asks for less motion. */
  readonly device: boolean;
  /** The app's own Reduce motion switch is on. */
  readonly app: boolean;
  /** Skip movement, because the device or the switch asks for less motion. */
  readonly reduce: boolean;
  readonly setApp: (on: boolean) => void;
}

export function useMotionPreference(): MotionPreference {
  const device = useMediaQuery(DEVICE_REDUCES_MOTION_QUERY, true);
  const [app, setApp] = useLocalStorage(REDUCE_MOTION_KEY, false, flag);
  return { device, app, reduce: device || app, setApp };
}
