import { useCallback, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { sheet, sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { lightGround, paintGround, shadeGround } from "./ground";
import { paintPerson } from "./person";
import type { Pose } from "./person";
import { SHOP, paintShop } from "./shop";

/** CSS pixels to one of the scene's dots. */
const DOT = 2;

/** On a phone the shop has one shelf and the road is lower. Each number is in dots. */
const WIDE = { height: 114, pavement: 8, road: 24, shelves: 2 } as const;
const NARROW = { height: 79, pavement: 5, road: 20, shelves: 1 } as const;

/** What the person does, and from which second. Then it starts again. */
const HABITS: readonly (readonly [from: number, pose: Pose])[] = [
  [0, "still"],
  [9, "tilt"],
  [11.5, "still"],
  [21, "ease"],
  [25, "still"],
];
const ROUND = 26;

const poseAt = (time: number): Pose =>
  HABITS.findLast(([from]) => from <= time % ROUND)?.[1] ?? "still";

type Scene = {
  readonly pen: Pen;
  readonly still: HTMLCanvasElement;
  readonly person: { readonly x: number; readonly foot: number; readonly ink: string };
};

function paintScene(canvas: HTMLCanvasElement, across: number, dark: boolean): Scene {
  const { height, pavement, road, shelves } = across < 640 ? NARROW : WIDE;
  const width = Math.ceil(across / DOT);
  const pen = sized(canvas, width, height);
  canvas.style.width = `${width * DOT}px`;
  const kerb = height - road;
  const foot = kerb - pavement;
  const left = Math.round((width - SHOP.width) / 2);
  const cases = left + SHOP.cases;
  const still = sheet(width, height);
  paintGround(still, dark, foot, kerb);
  if (dark) lightGround(still, cases, foot);
  else shadeGround(still, left + SHOP.width, foot);
  paintShop(still, dark, left, foot, shelves);
  return {
    pen,
    still: still.canvas,
    person: { x: left + SHOP.looker, foot: foot + 4, ink: dark ? "#050505" : "#141414" },
  };
}

function drawScene({ pen, still, person }: Scene, pose: Pose) {
  const { image, width, height } = paintPerson(pose, person.ink);
  pen.clearRect(0, 0, still.width, still.height);
  pen.drawImage(still, 0, 0);
  pen.drawImage(image, person.x - Math.round(width / 2), person.foot - height);
}

/** Someone looks into the window of a small figure shop in Akihabara. */
export default function SideStreet() {
  const { reduce } = useMotionPreference();
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const timeRef = useRef(0);

  const measure = useCallback(() => {
    const [root, canvas] = [rootRef.current, canvasRef.current];
    if (!root || !canvas) return;
    sceneRef.current = paintScene(canvas, root.clientWidth, dark);
    drawScene(sceneRef.current, reduce ? "still" : poseAt(timeRef.current));
  }, [dark, reduce]);

  const frame = useCallback((seconds: number) => {
    const before = poseAt(timeRef.current);
    timeRef.current += seconds;
    const pose = poseAt(timeRef.current);
    if (sceneRef.current && pose !== before) drawScene(sceneRef.current, pose);
  }, []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0">
      <canvas
        ref={canvasRef}
        className="absolute bottom-0 left-0 max-w-none [image-rendering:pixelated]"
      />
    </div>
  );
}
