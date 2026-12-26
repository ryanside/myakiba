import { useMediaQuery } from "@/hooks/use-media-query";

/** In pixels, as the sidebar's `min-[768px]:`, since a browser's text size moves Tailwind's `md:`. */
const MOBILE = "(width < 768px)";

export function useIsMobile() {
  return useMediaQuery(MOBILE);
}

/** Whether the window is a phone's now, for a choice that later widths must not change. */
export const isMobileNow = (): boolean => window.matchMedia(MOBILE).matches;
