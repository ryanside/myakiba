import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { useFrames, useMeasured } from "../train/stage";
import { layHall } from "./layout";
import type { Box, Room } from "./layout";
import { STAGE, Show } from "./show";

/** Games and hands move in steps, twenty to the second. */
const STEP = 1 / 20;

/** The page's own width where the section's padding grows for three-pixel dots. */
const LARGE = "(width >= 1024px)";

type Scene = {
  readonly show: Show;
  readonly pen: Pen;
  readonly scale: number;
};

function measureRoom(root: HTMLElement, scale: number): Room {
  const host = root.getBoundingClientRect();
  const section = root.closest("section");
  const place = ({ left, right, top, bottom }: DOMRect): Box => ({
    left: Math.round((left - host.left) / scale),
    right: Math.round((right - host.left) / scale),
    top: Math.round((top - host.top) / scale),
    bottom: Math.round((bottom - host.top) / scale),
  });
  const window = section?.querySelector("[data-app-window]") ?? root;
  const head = section?.querySelector("[data-section-head]");
  return {
    width: Math.ceil(host.width / scale),
    height: Math.ceil(host.height / scale),
    window: place(window.getBoundingClientRect()),
    words: Array.from(head?.children ?? [], (text) => {
      const range = document.createRange();
      range.selectNodeContents(text);
      return place(range.getBoundingClientRect());
    }),
  };
}

/** A game centre: a dark hall of machines around the app window. */
export default function Arcade() {
  const { reduce } = useMotionPreference();
  const rootRef = useRef<HTMLDivElement>(null);
  const hallRef = useRef<HTMLCanvasElement>(null);
  const showRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const waitRef = useRef(0);

  const measure = useCallback(() => {
    const [root, still, moving] = [rootRef.current, hallRef.current, showRef.current];
    if (!root || !still || !moving) return;
    const scale = window.matchMedia(LARGE).matches ? 3 : 2;
    const hall = layHall(measureRoom(root, scale));
    const show = new Show(hall);
    show.drawStill(sized(still, hall.width, hall.height));
    const pen = sized(moving, hall.width, hall.height - hall.base + STAGE);
    show.draw(pen);
    sceneRef.current = { show, pen, scale };
    for (const canvas of [still, moving]) {
      canvas.style.width = `${canvas.width * scale}px`;
      canvas.style.height = `${canvas.height * scale}px`;
    }
    moving.style.top = `${(hall.base - STAGE) * scale}px`;
  }, []);

  const frame = useCallback((seconds: number) => {
    const scene = sceneRef.current;
    waitRef.current += seconds;
    if (!scene || waitRef.current < STEP) return;
    waitRef.current %= STEP;
    scene.show.tick(STEP);
    scene.show.draw(scene.pen);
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
      <canvas ref={showRef} className="absolute left-0" />
    </div>
  );
}
