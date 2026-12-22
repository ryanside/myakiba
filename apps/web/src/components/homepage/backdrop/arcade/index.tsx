import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useVariant } from "../../variants";
import { sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { CloseUp } from "./close-up";
import { layHall } from "./layout";
import type { Room } from "./layout";
import { paletteFor } from "./palette";
import { STAGE, Show } from "./show";

/** Games and hands move in steps, twenty to the second. */
const STEP = 1 / 20;

/** The page's own width where the section's padding grows for three-pixel dots. */
const LARGE = "(width >= 1024px)";

type Scene = {
  readonly show: Show;
  readonly pen: Pen;
  readonly scale: number;
  /** The mix's monitors. */
  readonly closeUp: CloseUp | undefined;
};

function measureRoom(root: HTMLElement, scale: number): Room {
  const host = root.getBoundingClientRect();
  const window = root.closest("section")?.querySelector("[data-app-window]") ?? root;
  const view = window.getBoundingClientRect();
  return {
    width: Math.ceil(host.width / scale),
    height: Math.ceil(host.height / scale),
    window: {
      left: Math.round((view.left - host.left) / scale),
      right: Math.round((view.right - host.left) / scale),
      top: Math.round((view.top - host.top) / scale),
      bottom: Math.round((view.bottom - host.top) / scale),
    },
  };
}

/** A game centre: a row of machines under the app window, and their light on the floor. */
export default function Arcade() {
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const hallRef = useRef<HTMLCanvasElement>(null);
  const closeUpRef = useRef<HTMLCanvasElement>(null);
  const showRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const waitRef = useRef(0);

  const measure = useCallback(() => {
    const [root, still, moving] = [rootRef.current, hallRef.current, showRef.current];
    if (!root || !still || !moving) return;
    const scale = window.matchMedia(LARGE).matches ? 3 : 2;
    const hall = layHall(measureRoom(root, scale));
    const show = new Show(hall, paletteFor(dark));
    show.drawStill(sized(still, hall.width, hall.height));
    const pen = sized(moving, hall.width, hall.height - hall.base + STAGE);
    const near = closeUpRef.current;
    const closeUp = near ? new CloseUp(near, hall.width, scale, hall.base - STAGE) : undefined;
    show.draw(pen, closeUp);
    sceneRef.current = { show, pen, scale, closeUp };
    for (const canvas of [still, moving]) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    moving.style.top = `${(hall.base - STAGE) * scale}px`;
  }, [dark]);

  const frame = useCallback((seconds: number) => {
    const scene = sceneRef.current;
    waitRef.current += seconds;
    if (!scene || waitRef.current < STEP) return;
    waitRef.current %= STEP;
    scene.show.tick(STEP);
    scene.show.draw(scene.pen, scene.closeUp);
  }, []);

  useEffect(() => {
    const root = rootRef.current;
    const section = root?.closest("section");
    if (!root || !section || reduce) return;
    const find = ({ clientX, clientY }: MouseEvent) => {
      const scene = sceneRef.current;
      if (!scene) return null;
      const host = root.getBoundingClientRect();
      const x = Math.round((clientX - host.left) / scene.scale);
      const y = Math.round((clientY - host.top) / scene.scale);
      const seat = scene.show.seatAt(x, y);
      return seat && { show: scene.show, seat, x, y };
    };
    const point = (event: MouseEvent) => {
      section.style.cursor = find(event) ? "pointer" : "";
    };
    const pay = (event: MouseEvent) => {
      const found = find(event);
      found?.show.drop(found.seat, found.x, found.y);
    };
    section.addEventListener("pointermove", point);
    section.addEventListener("click", pay);
    return () => {
      section.style.cursor = "";
      section.removeEventListener("pointermove", point);
      section.removeEventListener("click", pay);
    };
  }, [reduce]);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={hallRef} className="absolute top-0 left-0" />
      {mix ? <canvas ref={closeUpRef} className="absolute left-0" /> : null}
      <canvas ref={showRef} className="absolute left-0" />
    </div>
  );
}
