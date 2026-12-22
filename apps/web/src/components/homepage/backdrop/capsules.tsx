import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import type { BackdropProps } from "./backdrop";
import { runStage } from "./capsules/stage";

export default function Backdrop({ place }: BackdropProps) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.closest("section");
    if (!canvas || !section) return;
    return runStage(canvas, section, place, reduce);
  }, [place, reduce]);

  return (
    <>
      <canvas ref={ref} className="absolute top-0 left-0 [image-rendering:pixelated]" />
      {place === "closing" && <div className="absolute inset-x-0 bottom-0 h-px bg-foreground" />}
    </>
  );
}
