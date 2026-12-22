import { useEffect, useRef } from "react";
import { CATCH_MS, catchLevel } from "@/components/homepage/dither";
import { mixed } from "@/components/homepage/mix";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "./backdrop";
import type { AddDetail } from "./backdrop";
import { throwLight } from "./street/glow";
import { layOut } from "./street/layout";
import type { Fit } from "./street/layout";
import { drawMix } from "./street/mix";
import { loadMixPlate } from "./street/mix/plate";
import { createNight, paintDay } from "./street/paint";
import type { Night } from "./street/paint";
import { loadPlate } from "./street/plate";
import type { Plate } from "./street/plate";

/** The dots stay square only when each one is a whole number of the screen's own pixels. */
function dotSize(width: number): number {
  const ratio = window.devicePixelRatio || 1;
  const ideal =
    width < 640 ? 2.75 : Math.max(Math.min(4.75, Math.max(3, width / 400)), width / 640);
  return Math.round(ideal * ratio) / ratio;
}

const WORDS_HALF = 450;

function measure(section: HTMLElement, dot: number): Fit {
  const origin = section.getBoundingClientRect();
  const app = section.querySelector("[data-hero-window]")?.getBoundingClientRect();
  const words = section.querySelector("[data-hero-words]")?.getBoundingClientRect();
  const down = (y: number | undefined) => Math.round(((y ?? origin.top) - origin.top) / dot);
  return {
    columns: Math.ceil(section.clientWidth / dot),
    rows: Math.ceil(section.clientHeight / dot),
    ledge: down(app?.top),
    words: { top: down(words?.top), bottom: down(words?.bottom), half: WORDS_HALF / dot },
  };
}

/** Signs that are still dark when the page opens, in the order they come on. */
const LATE = [2, 6, 1] as const;
/** Signs that restart as items are added. These stay in sight at every width. */
const RESTART = [1, 6, 2, 14, 8] as const;

function start(canvas: HTMLCanvasElement, section: HTMLElement, plate: Plate, still: boolean) {
  const context = canvas.getContext("2d");
  const root = document.documentElement;
  const switched = new Map<number, number>();
  const opened = performance.now();
  if (!still) for (const [i, id] of LATE.entries()) switched.set(id, opened + 500 + i * 260);

  let frame = new ImageData(1, 1);
  let pixels = new Uint32Array(frame.data.buffer);
  let night: Night | undefined;
  let day: (() => void) | undefined;
  let request = 0;

  const draw = (now: number) => {
    request = 0;
    if (root.classList.contains("dark")) {
      night?.paint(pixels, (id) => {
        const at = switched.get(id);
        return at === undefined ? 1 : catchLevel(now - at);
      });
      if ([...switched.values()].some((at) => now - at < CATCH_MS)) wake();
    } else day?.();
    context?.putImageData(frame, 0, 0);
  };
  const wake = () => {
    request ||= requestAnimationFrame(draw);
  };

  const fit = () => {
    const dot = dotSize(section.clientWidth);
    const street = layOut(plate, measure(section, dot));
    canvas.width = street.columns;
    canvas.height = street.rows;
    canvas.style.width = `${street.columns * dot}px`;
    canvas.style.height = `${street.rows * dot}px`;
    frame = new ImageData(street.columns, street.rows);
    pixels = new Uint32Array(frame.data.buffer);
    if (mixed()) ({ night, day } = drawMix(street, pixels));
    else {
      const { grid, all } = throwLight(street);
      night = createNight(street, grid, all);
      day = () => paintDay(street, pixels);
    }
    draw(performance.now());
  };

  let sizing = 0;
  const onSize = () => {
    cancelAnimationFrame(sizing);
    sizing = requestAnimationFrame(fit);
  };

  let turn = 0;
  const onAdd = (event: Event) => {
    if (!root.classList.contains("dark")) return;
    const { figures } = (event as CustomEvent<AddDetail>).detail;
    for (const i of figures.keys()) {
      const id = RESTART[turn % RESTART.length];
      if (id !== undefined) switched.set(id, performance.now() + i * 170);
      turn++;
    }
    wake();
  };

  const themes = new MutationObserver(wake);
  const sizes = new ResizeObserver(onSize);
  themes.observe(root, { attributeFilter: ["class"] });
  sizes.observe(section);
  if (!still) window.addEventListener(ADD_EVENT, onAdd);
  return () => {
    cancelAnimationFrame(request);
    cancelAnimationFrame(sizing);
    themes.disconnect();
    sizes.disconnect();
    window.removeEventListener(ADD_EVENT, onAdd);
  };
}

/** Akihabara's main street. At night its signs and windows are the light, and the walls and the
    road only catch it. By day it is the same street in the sun. */
export default function Street() {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();

  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    const begin = async () => {
      const plate = await (mixed() ? loadMixPlate() : loadPlate());
      const section = ref.current?.closest("section");
      if (!gone && ref.current && section) stop = start(ref.current, section, plate, reduce);
    };
    void begin();
    return () => {
      gone = true;
      stop?.();
    };
  }, [reduce]);

  return (
    <canvas ref={ref} className="absolute top-0 left-0 max-w-none [image-rendering:pixelated]" />
  );
}
