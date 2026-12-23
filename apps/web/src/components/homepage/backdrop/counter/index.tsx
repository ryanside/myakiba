import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { sized } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { paletteFor } from "./palette";
import { STILL, momentAt } from "./round";
import { GROUP, drawCounter, drawGroup } from "./stage";

/** CSS pixels to one art pixel. */
const DOT = 2;

/** A shop's till: a few things go into one bag, and the total goes up. */
export default function Counter() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const counterRef = useRef<HTMLCanvasElement>(null);
  const groupRef = useRef<HTMLCanvasElement>(null);
  const timeRef = useRef(STILL);

  const measure = useCallback(() => {
    const [root, counter, group] = [rootRef.current, counterRef.current, groupRef.current];
    if (!root || !counter || !group) return;
    const width = Math.ceil(root.offsetWidth / DOT);
    const palette = paletteFor(dark);
    drawCounter(sized(counter, width, GROUP.height), palette, width);
    drawGroup(
      sized(group, GROUP.width, GROUP.height),
      palette,
      momentAt(reduce ? STILL : timeRef.current),
    );
    for (const canvas of [counter, group]) {
      canvas.style.width = `${canvas.width * DOT}px`;
      canvas.style.height = `${canvas.height * DOT}px`;
    }
    group.style.left = `${Math.round((width - GROUP.width) / 2) * DOT}px`;
  }, [dark, reduce]);

  const frame = useCallback(
    (seconds: number) => {
      const before = momentAt(timeRef.current);
      timeRef.current += seconds;
      const now = momentAt(timeRef.current);
      const pen = groupRef.current?.getContext("2d");
      if (!pen || (now.share === before.share && now.bagged === before.bagged)) return;
      drawGroup(pen, paletteFor(dark), now);
    },
    [dark],
  );

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div
      ref={rootRef}
      className="absolute inset-0 [&>canvas]:absolute [&>canvas]:bottom-0 [&>canvas]:left-0 [&>canvas]:[image-rendering:pixelated]"
    >
      <canvas ref={counterRef} />
      <canvas ref={groupRef} />
    </div>
  );
}
