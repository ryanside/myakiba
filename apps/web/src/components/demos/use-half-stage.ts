import { useMediaQuery } from "@/hooks/use-media-query";

export function useHalfStage(phone: { readonly width: number; readonly height: number }) {
  const half = useMediaQuery("(width >= 1280px)");
  return {
    half,
    compact: half ? { below: 760, width: 440, height: 350 } : { below: 560, ...phone },
  };
}
