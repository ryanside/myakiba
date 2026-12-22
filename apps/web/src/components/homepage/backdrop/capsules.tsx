import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { runStage } from "./capsules/stage";
import type { CapsulesPlace, Won } from "./capsules/stage";

const NOTHING: Won = () => [];

export default function Capsules({
  place,
  won = NOTHING,
}: {
  readonly place: CapsulesPlace;
  readonly won?: Won;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.closest("section");
    if (!canvas || !section) return;
    return runStage(canvas, section, place, reduce, won);
  }, [place, reduce, won]);

  return (
    <>
      <canvas ref={ref} className="absolute top-0 left-0 [image-rendering:pixelated]" />
      <div className="absolute inset-x-0 bottom-0 h-px bg-foreground" />
    </>
  );
}
