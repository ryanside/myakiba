import { useEffect, useRef } from "react";
import { CATCH_MS, catchLevel } from "@/components/homepage/dither";
import { useMotionPreference } from "@/hooks/use-appearance";
import { ADD_EVENT } from "./backdrop";
import type { AddDetail } from "./backdrop";
import { throwLight } from "./street/glow";
import { layOut } from "./street/layout";
import type { Fit } from "./street/layout";
import { createPainter } from "./street/paint";
import type { Painter } from "./street/paint";
import { loadPlate } from "./street/plate";
import type { Plate } from "./street/plate";

/** The dots stay square only when each one is a whole number of the screen's own pixels. */
function dotSize(width: number): number {
  const ratio = window.devicePixelRatio || 1;
  const ideal =
    width < 640 ? 2.75 : Math.max(Math.min(4.75, Math.max(3, width / 400)), width / 640);
  return Math.round(ideal * ratio) / ratio;
}

/** The headline changes as it plays, so the street keeps the same room for every line. */
const HEADLINE_HALF = 400;

function measure(section: HTMLElement, dot: number): Fit {
  const origin = section.getBoundingClientRect();
  const app = section.querySelector("[data-hero-window]")?.getBoundingClientRect();
  const middle = origin.left + origin.width / 2;
  const words = [...section.querySelectorAll("[data-hero-words] :is(h1, p, a, button)")].map(
    (element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      const { top, bottom, left, right } = range.getBoundingClientRect();
      const half = element.tagName === "H1" ? HEADLINE_HALF : 0;
      return {
        left: (Math.min(left, middle - half) - origin.left) / dot,
        right: (Math.max(right, middle + half) - origin.left) / dot,
        top: (top - origin.top) / dot,
        bottom: (bottom - origin.top) / dot,
      };
    },
  );
  return {
    columns: Math.ceil(section.clientWidth / dot),
    rows: Math.ceil(section.clientHeight / dot),
    ledge: Math.round(((app?.top ?? origin.top) - origin.top) / dot),
    words,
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
  let painter: Painter | undefined;
  /** The picture on the canvas. A tube's stutter has few steps, so most frames change nothing. */
  let shown = "";
  let request = 0;

  const draw = (now: number) => {
    request = 0;
    const hour = root.classList.contains("dark") ? "night" : "day";
    const levels = new Map([...switched].map(([id, at]) => [id, catchLevel(now - at)]));
    if ([...switched.values()].some((at) => now - at < CATCH_MS)) wake();
    const look = `${hour} ${[...levels].join(" ")}`;
    if (look === shown) return;
    shown = look;
    painter?.paint(pixels, hour, (id) => levels.get(id) ?? 1);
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
    const { grid, all } = throwLight(street);
    painter = createPainter(street, grid, all);
    shown = "";
    draw(performance.now());
  };

  let sizing = 0;
  const onSize = () => {
    cancelAnimationFrame(sizing);
    sizing = requestAnimationFrame(fit);
  };

  let turn = 0;
  const onAdd = (event: Event) => {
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
      const plate = await loadPlate();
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
