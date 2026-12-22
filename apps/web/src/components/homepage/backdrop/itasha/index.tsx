import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { openGarage } from "./cars";
import type { Garage } from "./cars";
import { DOT, layStreet } from "./layout";
import type { Street } from "./layout";
import { paletteFor } from "./palette";
import { Stage } from "./stage";

function measureStreet(root: HTMLElement): Street | undefined {
  const window = root.closest("section")?.querySelector("[data-app-window]");
  if (!window) return undefined;
  const host = root.getBoundingClientRect();
  const box = window.getBoundingClientRect();
  return layStreet({
    width: host.width,
    height: host.height,
    window: {
      left: box.left - host.left,
      top: box.top - host.top,
      right: box.right - host.left,
      bottom: box.bottom - host.top,
    },
  });
}

/** A side street in Akihabara. Itasha roll past under the app window and stop at the light. */
export default function Itasha() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const streetRef = useRef<HTMLCanvasElement>(null);
  const roadRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);
  const roundRef = useRef(0);

  const measure = useCallback(() => {
    const [root, street, road] = [rootRef.current, streetRef.current, roadRef.current];
    const laid = root ? measureStreet(root) : undefined;
    if (!street || !road || !laid) return;
    roundRef.current += 1;
    const round = roundRef.current;
    const build = (garage: Garage) => {
      if (round !== roundRef.current) return;
      const last = stageRef.current;
      const traffic = last?.street.width === laid.width ? last.traffic : undefined;
      stageRef.current = new Stage({ street, road }, laid, paletteFor(dark), garage, traffic);
      for (const canvas of [street, road]) {
        canvas.style.width = `${canvas.width * DOT}px`;
        canvas.style.height = `${canvas.height * DOT}px`;
      }
      road.style.top = `${laid.window.bottom * DOT}px`;
    };
    const load = async () => {
      try {
        build(await openGarage(laid.small));
      } catch (error) {
        console.error("The street's cars did not load.", error);
      }
    };
    queueMicrotask(load);
  }, [dark]);

  const frame = useCallback((seconds: number) => stageRef.current?.tick(seconds), []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  useEffect(() => {
    const root = rootRef.current;
    const section = root?.closest("section");
    if (!root || !section || reduce) return;
    const greet = (event: PointerEvent) => {
      const host = root.getBoundingClientRect();
      stageRef.current?.hail((event.clientX - host.left) / DOT, (event.clientY - host.top) / DOT);
    };
    section.addEventListener("pointermove", greet, { passive: true });
    section.addEventListener("pointerdown", greet, { passive: true });
    return () => {
      section.removeEventListener("pointermove", greet);
      section.removeEventListener("pointerdown", greet);
    };
  }, [reduce]);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={streetRef} className="absolute top-0 left-0 max-w-none" />
      <canvas ref={roadRef} className="absolute left-0 max-w-none" />
    </div>
  );
}
