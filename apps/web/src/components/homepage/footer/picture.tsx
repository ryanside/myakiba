import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import { runStage } from "./stage";
import type { Paint, Surface } from "./stage";

/** Composes a picture for the canvas it is given. It may read the footer around the canvas. */
export type Compose = (surface: Surface, canvas: HTMLCanvasElement) => Paint;

export function Picture({
  compose,
  className,
}: {
  readonly compose: Compose;
  readonly className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return runStage(canvas, reduce, (surface) => compose(surface, canvas));
  }, [compose, reduce]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("pointer-events-none absolute [image-rendering:pixelated]", className)}
    />
  );
}
