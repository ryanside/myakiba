import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { runStage } from "./capsules/stage";
import type { Won } from "./capsules/stage";

export default function Capsules({ won }: { readonly won: Won }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.closest("section");
    if (!canvas || !section) return;
    return runStage(canvas, section, reduce, won);
  }, [reduce, won]);

  return (
    <>
      <canvas ref={ref} className="absolute top-0 left-0 [image-rendering:pixelated]" />
      <div className="absolute inset-x-0 bottom-0 h-px bg-(--home-rule)" />
    </>
  );
}
