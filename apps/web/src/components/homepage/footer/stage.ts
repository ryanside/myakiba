import { pack } from "@/components/homepage/dither";
import { Finisher } from "@/components/homepage/effect/finisher";

export type Rgb = readonly [r: number, g: number, b: number];

export type Spot = { readonly x: number; readonly y: number };

/** A canvas in its own dots. `dot` is the size of one in CSS pixels. */
export type Surface = {
  readonly width: number;
  readonly height: number;
  readonly dot: number;
  readonly dark: boolean;
  readonly pixels: Uint32Array;
};

export type Moment = {
  readonly now: number;
  /** Milliseconds since the picture was first seen, or infinity when nothing should move. */
  readonly age: number;
  readonly still: boolean;
  readonly pointer: Spot | null;
};

/** The share of a picture that has to be on screen before its story starts. */
const SEEN = 0.45;

/** Draws one moment and answers whether the next one differs. */
export type Paint = (moment: Moment) => boolean;

export const packRgb = ([r, g, b]: Rgb) => pack(r, g, b, 255);

/** The dots stay square only when each one is a whole number of the screen's own pixels. */
function dotSize(width: number): number {
  const ratio = window.devicePixelRatio || 1;
  let ideal = 3;
  if (width < 640) ideal = 2;
  if (width >= 1800) ideal = 4;
  return Math.max(1, Math.round(ideal * ratio)) / ratio;
}

/** Runs a picture until the returned function is called. It rests off screen and when nothing moves. */
export function runStage(
  canvas: HTMLCanvasElement,
  still: boolean,
  compose: (surface: Surface) => Paint,
): () => void {
  const root = document.documentElement;
  const finisher = new Finisher(canvas);
  let context: CanvasRenderingContext2D | null = null;
  let frame = new ImageData(1, 1);
  let paint: Paint | null = null;
  let request = 0;
  let onScreen = false;
  let since: number | null = null;
  let mouse: Spot | null = null;
  let dot = 1;

  const pointer = (): Spot | null => {
    if (!mouse) return null;
    const home = canvas.getBoundingClientRect();
    return { x: (mouse.x - home.left) / dot, y: (mouse.y - home.top) / dot };
  };

  const draw = (now: number) => {
    request = 0;
    if (!paint) return;
    const age = still ? Infinity : now - (since ?? now);
    const moving = paint({ now, age, still, pointer: still ? null : pointer() });
    context?.putImageData(frame, 0, 0);
    finisher.show(dot);
    if (moving && !still) wake();
  };
  const wake = () => {
    if (onScreen) request ||= requestAnimationFrame(draw);
  };

  const fit = () => {
    if (canvas.clientWidth === 0 || canvas.clientHeight === 0) return;
    dot = dotSize(canvas.clientWidth);
    const width = Math.ceil(canvas.clientWidth / dot);
    const height = Math.ceil(canvas.clientHeight / dot);
    context = finisher.source(width, height).getContext("2d");
    frame = new ImageData(width, height);
    const pixels = new Uint32Array(frame.data.buffer);
    paint = compose({ width, height, dot, dark: root.classList.contains("dark"), pixels });
    draw(performance.now());
  };

  const sizes = new ResizeObserver(fit);
  const themes = new MutationObserver(fit);
  const seen = new IntersectionObserver(
    (entries) => {
      const entry = entries.at(-1);
      onScreen = entry?.isIntersecting ?? false;
      if (entry && entry.intersectionRatio >= SEEN) since ??= performance.now();
      wake();
    },
    { threshold: [0, SEEN] },
  );
  sizes.observe(canvas);
  themes.observe(root, { attributeFilter: ["class"] });
  seen.observe(canvas);

  const listening = new AbortController();
  const { signal } = listening;
  const onMove = (event: PointerEvent) => {
    mouse = { x: event.clientX, y: event.clientY };
    wake();
  };
  const onLift = (event: PointerEvent) => {
    if (event.pointerType !== "mouse") onLeave();
  };
  const onLeave = () => {
    mouse = null;
    wake();
  };
  if (!still) {
    window.addEventListener("pointermove", onMove, { signal, passive: true });
    window.addEventListener("pointerdown", onMove, { signal, passive: true });
    window.addEventListener("pointerup", onLift, { signal, passive: true });
    window.addEventListener("pointercancel", onLeave, { signal, passive: true });
    root.addEventListener("pointerleave", onLeave, { signal });
    window.addEventListener("scroll", wake, { signal, passive: true });
  }

  return () => {
    cancelAnimationFrame(request);
    listening.abort();
    sizes.disconnect();
    themes.disconnect();
    seen.disconnect();
  };
}
