import { useCallback, useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { useVariant } from "../../variants";
import { sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { useDark, useFrames, useMeasured } from "../train/stage";
import { layShop } from "./layout";
import type { Shop } from "./layout";
import { paletteFor } from "./palette";
import type { Palette } from "./palette";
import { ROUND, STILL, momentAt } from "./round";
import { drawShop } from "./shop";
import { drawStage } from "./stage";
import { DisplayLamps } from "./till";

type Scene = {
  readonly shop: Shop;
  readonly palette: Palette;
  readonly pen: Pen;
  /** The mix's display. */
  readonly lamps: DisplayLamps | undefined;
};

/** From this section width up, one art pixel is three CSS pixels instead of two. */
const ROOMY = 1000;

function shopIn(root: HTMLElement, scale: number): Shop | undefined {
  const window = root.closest("section")?.querySelector("[data-app-window]");
  if (!window) return undefined;
  const host = root.getBoundingClientRect();
  const view = window.getBoundingClientRect();
  const across = (x: number) => Math.round((x - host.left) / scale);
  const down = (y: number) => Math.round((y - host.top) / scale);
  return layShop({
    width: Math.ceil(host.width / scale),
    height: Math.ceil(host.height / scale),
    window: {
      left: across(view.left),
      right: across(view.right),
      top: down(view.top),
      bottom: down(view.bottom),
    },
  });
}

/** The till of a figure shop: you put your things down, and the clerk rings them up. */
export default function Counter() {
  const { reduce } = useMotionPreference();
  const mix = useVariant("effect") === "mix";
  const dark = useDark();
  const rootRef = useRef<HTMLDivElement>(null);
  const shopRef = useRef<HTMLCanvasElement>(null);
  const lampsRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<Scene | null>(null);
  const timeRef = useRef(STILL - 2);
  const roundRef = useRef(0);
  const lookRef = useRef(0);

  const show = useCallback((time: number) => {
    const scene = sceneRef.current;
    if (!scene) return;
    const moment = momentAt(time, roundRef.current);
    const watch = { look: lookRef.current, blink: time % 3.7 > 3.58 };
    const { pen, palette, shop, lamps } = scene;
    drawStage(pen, palette, shop, moment, roundRef.current, watch, lamps);
  }, []);

  const measure = useCallback(() => {
    const [root, back, stage] = [rootRef.current, shopRef.current, stageRef.current];
    if (!root || !back || !stage) return;
    const scale = root.offsetWidth >= ROOMY ? 3 : 2;
    const shop = shopIn(root, scale);
    if (!shop) return;
    const palette = paletteFor(dark);
    drawShop(sized(back, shop.width, shop.height), palette, shop);
    const { left, top } = shop.display;
    const lamps = lampsRef.current && new DisplayLamps(lampsRef.current, left, top, scale);
    sceneRef.current = {
      shop,
      palette,
      pen: sized(stage, shop.width, shop.height),
      lamps: lamps ?? undefined,
    };
    for (const canvas of [back, stage]) {
      canvas.style.width = `${shop.width * scale}px`;
      canvas.style.height = `${shop.height * scale}px`;
    }
    show(reduce ? STILL : timeRef.current);
  }, [dark, reduce, show]);

  const frame = useCallback(
    (seconds: number) => {
      timeRef.current += seconds;
      if (timeRef.current >= ROUND) {
        timeRef.current -= ROUND;
        roundRef.current += 1;
      }
      show(timeRef.current);
    },
    [show],
  );

  useEffect(() => {
    /* The clerk keeps an eye on whoever is pointing at things. */
    const follow = ({ clientX }: PointerEvent) => {
      const scene = sceneRef.current;
      const root = rootRef.current;
      if (!scene || !root) return;
      const face = (scene.shop.clerk / scene.shop.width) * root.offsetWidth;
      const aside = clientX - face;
      lookRef.current = Math.abs(aside) < 90 ? 0 : Math.sign(aside);
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, []);

  useMeasured(rootRef, measure);
  useFrames(rootRef, reduce, frame);

  return (
    <div ref={rootRef} className="absolute inset-0 [&>canvas]:[image-rendering:pixelated]">
      <canvas ref={shopRef} className="absolute top-0 left-0" />
      {mix ? <canvas ref={lampsRef} className="absolute" /> : null}
      <canvas ref={stageRef} className="absolute top-0 left-0" />
    </div>
  );
}
