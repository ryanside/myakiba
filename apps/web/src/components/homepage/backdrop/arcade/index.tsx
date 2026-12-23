import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { paletteFor } from "./palette";
import { HEIGHT, Stage } from "./stage";

/** CSS pixels to a dot. */
const SCALE = 2;
/** Seconds from one step of the game to the next. */
const STEP = 1 / 3;

/** Three arcade machines under the app window, one with a player and one with the high scores. */
export default function Arcade() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<{ readonly stage: Stage; readonly pen: Pen } | null>(null);
  const waitRef = useRef(0);

  const measure = useCallback(() => {
    const [root, canvas] = [rootRef.current, canvasRef.current];
    if (!root || !canvas) return;
    const width = Math.ceil(root.offsetWidth / SCALE);
    const stage = new Stage(width, paletteFor(dark));
    const pen = sized(canvas, width, HEIGHT);
    canvas.style.width = `${width * SCALE}px`;
    stage.draw(pen);
    sceneRef.current = { stage, pen };
  }, [dark]);

  const frame = useCallback((seconds: number) => {
    const scene = sceneRef.current;
    waitRef.current += seconds;
    if (!scene || waitRef.current < STEP) return;
    waitRef.current %= STEP;
    scene.stage.step();
    scene.stage.draw(scene.pen);
  }, []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0">
      <canvas ref={canvasRef} className="absolute bottom-0 left-0 [image-rendering:pixelated]" />
    </div>
  );
}
