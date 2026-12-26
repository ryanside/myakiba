import { useMediaQuery } from "@/hooks/use-media-query";

/** Tailwind's `max-md`, so a page switches at the same width as its CSS, fractions included. */
const MOBILE = "(width < 768px)";

export function useIsMobile() {
  return useMediaQuery(MOBILE);
}
