import { useMediaQuery } from "@/hooks/use-media-query";

export function useNarrow(): boolean {
  return useMediaQuery("(width < 1024px)");
}
