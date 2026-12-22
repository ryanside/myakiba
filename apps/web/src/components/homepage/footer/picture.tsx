import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { cn } from "@/lib/utils";
import { useVariant } from "../variants";
import { runStage } from "./stage";
import type { Paint, Surface } from "./stage";

/** Composes a picture for the canvas it is given. It may read the footer around the canvas. */
export type Compose = (
  surface: Surface & { readonly mix: boolean },
  canvas: HTMLCanvasElement,
) => Paint;

export function Picture({
  compose,
  className,
}: {
  readonly compose: Compose;
  readonly className?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return runStage(canvas, reduce, (surface) => compose({ ...surface, mix }, canvas));
  }, [compose, reduce, mix]);

  return (
    <canvas
      ref={ref}
      aria-hidden
      className={cn("pointer-events-none absolute [image-rendering:pixelated]", className)}
    />
  );
}
