import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { HEIGHT } from "./train/car";
import { LENGTH, drawDoors, drawTrain } from "./train/consist";
import { paletteFor } from "./train/palette";
import type { Palette } from "./train/palette";
import { sized } from "./train/pixels";
import type { Pen } from "./train/pixels";
import { DEPTH, MARGIN, drawPlatform, drawSpill, placeStation } from "./train/platform";
import type { Places } from "./train/platform";
import { slideTo, useDark, useFrames, useMeasured } from "./train/stage";
import { CYCLE, STANDING, doorsAt, offsetAt } from "./train/timetable";

/** An art dot in CSS pixels. */
const DOT = 2;

type Scene = {
  readonly palette: Palette;
  readonly places: Places;
  /** The train's own pen, from its left end. */
  readonly train: Pen;
  open: number;
};

/** A train is due, as a release is, and someone waits for it at the platform's edge. */
export default function Station() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const platformRef = useRef<HTMLCanvasElement>(null);
  const trainRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const timeRef = useRef(STANDING);

  const show = useCallback((time: number) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const { palette, places, train } = scene;
    const { width, stop } = places;
    const offset = offsetAt(time);
    const run = (offset < 0 ? stop + LENGTH : width - stop) + MARGIN;
    slideTo(train.canvas, (stop - MARGIN + offset * run) * DOT);
    const open = doorsAt(time);
    if (open === scene.open) return;
    scene.open = open;
    drawDoors(train, palette, open);
  }, []);

  const measure = useCallback(() => {
    const [root, platform, train] = [rootRef.current, platformRef.current, trainRef.current];
    const window = root?.closest("section")?.querySelector("[data-app-window]");
    if (!root || !platform || !train || !window) return;
    const host = root.getBoundingClientRect();
    const view = window.getBoundingClientRect();
    const across = (x: number) => Math.round((x - host.left) / DOT);
    const palette = paletteFor(dark);
    const places = placeStation(across(host.right), across(view.left), across(view.right));
    drawPlatform(sized(platform, places.width, HEIGHT + DEPTH), palette, places);
    const pen = sized(train, LENGTH + 2 * MARGIN, HEIGHT + DEPTH);
    drawSpill(pen, palette);
    pen.translate(MARGIN, 0);
    drawTrain(pen, palette);
    for (const canvas of [platform, train]) {
      canvas.style.width = `${canvas.width * DOT}px`;
      canvas.style.height = `${canvas.height * DOT}px`;
    }
    sceneRef.current = { palette, places, train: pen, open: 0 };
    show(reduce ? STANDING : timeRef.current);
  }, [dark, reduce, show]);

  const frame = useCallback(
    (seconds: number) => {
      timeRef.current = (timeRef.current + seconds) % CYCLE;
      show(timeRef.current);
    },
    [show],
  );

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0 isolate [&>canvas]:[image-rendering:pixelated]">
      {/* The page's effect takes its dots from the first canvas, so the one that stays is first. */}
      <canvas ref={platformRef} className="absolute bottom-0 left-0" />
      <canvas ref={trainRef} className="absolute bottom-0 left-0 -z-10 will-change-transform" />
    </div>
  );
}
