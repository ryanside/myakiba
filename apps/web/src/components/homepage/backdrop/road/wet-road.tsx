import { useEffect, useRef } from "react";
import { useMotionPreference } from "@/hooks/use-appearance";
import { CELL, blur, cellAt, cellsOf, gridOf, mirror, sampler } from "./light";
import { readPixels } from "./pixels";
import type { Pixels } from "./pixels";
import { createRoad } from "./road";
import type { PaintRoad } from "./road";

/** A baked picture of a town that ends at its kerb, in its own pixels. */
export type Town = {
  readonly src: string;
  readonly columns: number;
  /** The row the road starts on. */
  readonly kerb: number;
  readonly dark: boolean;
};

const CALM_MS = 48;
const SHARE = 1 / (CELL * CELL);

/** How much of a pixel is a lamp. At night only what shines reaches the road, not a grey wall. */
function shines(r: number, g: number, b: number): number {
  const brightest = Math.max(r, g, b);
  const colour = brightest - Math.min(r, g, b);
  return Math.min(1, Math.max(0, (brightest + colour * 0.6 - 90) / 130));
}

/** Many lamps together add up to white. This brings back their colour and keeps the road from glaring. */
function settle(cells: Float32Array) {
  for (let at = 0; at < cells.length; at += 3) {
    const [r = 0, g = 0, b = 0] = cells.subarray(at, at + 3);
    const mean = (r + g + b) / 3;
    const calm = 1 / (1 + mean / 480);
    cells[at] = Math.max(0, mean + (r - mean) * 1.9) * calm;
    cells[at + 1] = Math.max(0, mean + (g - mean) * 1.9) * calm;
    cells[at + 2] = Math.max(0, mean + (b - mean) * 1.9) * calm;
  }
}

/** The town's light laid on `rows` of road below it. */
function lightOf({ columns, kerb, dark }: Town, pixels: Pixels, rows: number) {
  const grid = gridOf(columns, kerb + rows);
  const town = cellsOf(grid);
  for (let at = 0; at < columns * kerb; at++) {
    const [r = 0, g = 0, b = 0, alpha = 0] = pixels.subarray(at * 4, at * 4 + 4);
    if (alpha === 0) continue;
    const share = SHARE * (dark ? shines(r, g, b) * 1.35 : 1);
    const cell = cellAt(grid, at % columns, Math.floor(at / columns));
    town[cell] = (town[cell] ?? 0) + r * share;
    town[cell + 1] = (town[cell + 1] ?? 0) + g * share;
    town[cell + 2] = (town[cell + 2] ?? 0) + b * share;
  }
  const onRoad = cellsOf(grid);
  // A long road shows the same town as a short one, only taller.
  const squash = Math.min(1.45, (kerb * 0.62) / rows);
  const edge = Math.floor(kerb / CELL);
  const near = blur(town, grid, 4, 3);
  mirror(near, onRoad, grid, { kerb: edge, gain: dark ? 2.6 : 1, squash });
  if (dark) {
    mirror(blur(town, grid, 12, 8), onRoad, grid, { kerb: edge, gain: 1.5, squash });
    settle(onRoad);
  }
  const read = sampler(onRoad, grid);
  return (x: number, y: number, into: Float32Array) => read(x, y + kerb, into);
}

function start(canvas: HTMLCanvasElement, town: Town, still: boolean) {
  const section = canvas.closest("section");
  const context = canvas.getContext("2d");
  let pixels: Pixels | undefined;
  let frame = new ImageData(1, 1);
  let target = new Uint32Array(frame.data.buffer);
  let road: PaintRoad | undefined;
  let request = 0;
  let seen = true;
  let gone = false;
  let lastPaint = 0;
  const opened = performance.now();

  const paint = (now: number) => {
    request = 0;
    if (gone || !road || !context) return;
    if (now - lastPaint >= CALM_MS) {
      lastPaint = now;
      road(target, still ? 0 : (now - opened) / 1000);
      context.putImageData(frame, 0, 0);
    }
    if (town.dark && !still) wake();
  };
  const wake = () => {
    if (!gone && seen && !document.hidden) request ||= requestAnimationFrame(paint);
  };

  const fit = () => {
    if (gone || !pixels || !section) return;
    const box = canvas.getBoundingClientRect();
    const dot = box.width / town.columns;
    const page = section.getBoundingClientRect();
    const rows = Math.max(1, Math.ceil((page.bottom - box.top) / dot));
    canvas.width = town.columns;
    canvas.height = rows;
    canvas.style.height = `${rows * dot}px`;
    frame = new ImageData(town.columns, rows);
    target = new Uint32Array(frame.data.buffer);
    road = createRoad({
      columns: town.columns,
      rows,
      middle: (page.left + page.width / 2 - box.left) / dot,
      dark: town.dark,
      lightAt: lightOf(town, pixels, rows),
    });
    lastPaint = -CALM_MS;
    paint(performance.now());
  };

  const load = async () => {
    try {
      pixels = await readPixels(town.src, town.columns, town.kerb);
      fit();
    } catch (error) {
      reportError(error);
    }
  };

  const sizes = new ResizeObserver(fit);
  const sight = new IntersectionObserver(([entry]) => {
    seen = entry?.isIntersecting ?? false;
    wake();
  });
  if (section) sizes.observe(section);
  sight.observe(canvas);
  document.addEventListener("visibilitychange", wake);
  void load();
  return () => {
    gone = true;
    cancelAnimationFrame(request);
    sizes.disconnect();
    sight.disconnect();
    document.removeEventListener("visibilitychange", wake);
  };
}

/** The road in front of a picture: it starts at the picture's kerb and runs to the section's end.
    It has to sit in the same box as the picture. */
export function WetRoad({ src, columns, kerb, dark }: Town) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { reduce } = useMotionPreference();
  useEffect(() => {
    if (!ref.current) return;
    return start(ref.current, { src, columns, kerb, dark }, reduce);
  }, [src, columns, kerb, dark, reduce]);
  return (
    <canvas
      ref={ref}
      className="absolute left-0 w-full max-w-none [image-rendering:pixelated]"
      style={{ top: `calc(${kerb} * var(--dot))` }}
    />
  );
}
