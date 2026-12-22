import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { layStreet } from "./layout";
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

/** A side street in Akihabara, seen from across the road: figures, plush and books in the windows. */
export default function SideStreet() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const streetRef = useRef<HTMLCanvasElement>(null);
  const peopleRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<Stage | null>(null);

  const measure = useCallback(() => {
    const [root, street, people] = [rootRef.current, streetRef.current, peopleRef.current];
    const laid = root ? measureStreet(root) : undefined;
    if (!street || !people || !laid) return;
    const time = reduce ? 0 : (stageRef.current?.time ?? 0);
    stageRef.current = new Stage({ street, people }, laid, paletteFor(dark), time);
  }, [dark, reduce]);

  const frame = useCallback((seconds: number) => stageRef.current?.tick(seconds), []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={streetRef} className="absolute top-0 left-0 max-w-none" />
      <canvas ref={peopleRef} className="absolute bottom-0 left-0 max-w-none" />
    </div>
  );
}
