import { mix } from "../arcade/palette";
import { box, sheet } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";

/** Fills a closed shape with whole dots and no soft edge. */
export function poly(pen: Pen, color: string, points: readonly Point[]) {
  pen.fillStyle = color;
  const rows = points.map(([, y]) => y);
  const last = Math.ceil(Math.max(...rows));
  for (let y = Math.floor(Math.min(...rows)); y < last; y++) {
    const level = y + 0.5;
    const cuts = points
      .flatMap(([x0, y0], i) => {
        const [x1, y1] = points[(i + 1) % points.length] ?? [x0, y0];
        return y0 <= level === y1 <= level ? [] : [x0 + ((level - y0) / (y1 - y0)) * (x1 - x0)];
      })
      .toSorted((a, b) => a - b);
    for (let i = 0; i + 1 < cuts.length; i += 2) {
      const from = Math.round(cuts[i] ?? 0);
      pen.fillRect(from, y, Math.round(cuts[i + 1] ?? 0) - from, 1);
    }
  }
}

export function oval(pen: Pen, color: string, x: number, y: number, rx: number, ry: number) {
  pen.fillStyle = color;
  for (let row = Math.floor(y - ry); row <= Math.ceil(y + ry); row++) {
    const off = (row + 0.5 - y) / ry;
    if (Math.abs(off) >= 1) continue;
    const half = rx * Math.sqrt(1 - off * off);
    const from = Math.round(x - half);
    pen.fillRect(from, row, Math.round(x + half) - from, 1);
  }
}

/** A round-ended limb that narrows from one end to the other. The sizes are radii. */
export function limb(
  pen: Pen,
  color: string,
  [x0, y0]: Point,
  [x1, y1]: Point,
  r0: number,
  r1: number,
) {
  const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
  for (let i = 0; i <= steps; i++) {
    const t = steps === 0 ? 0 : i / steps;
    const r = r0 + (r1 - r0) * t;
    oval(pen, color, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, r, r);
  }
}

/** Rings a drawing with one dot of `color`, behind it. */
export function ring(pen: Pen, color: string) {
  const { width, height } = pen.canvas;
  const around = sheet(width, height);
  for (const [x, y] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ] as const) {
    around.drawImage(pen.canvas, x, y);
  }
  around.globalCompositeOperation = "source-in";
  box(around, color, 0, 0, width, height);
  pen.globalCompositeOperation = "destination-over";
  pen.drawImage(around.canvas, 0, 0);
  pen.globalCompositeOperation = "source-over";
}

export type Tones = {
  readonly base: string;
  readonly shade: string;
  readonly light: string;
  readonly line: string;
};

export const tonesOf = (base: string, depth = 0.26): Tones => ({
  base,
  shade: mix(base, "#10101c", depth),
  light: mix(base, "#ffffff", 0.24),
  line: mix(base, "#0c0a12", 0.62),
});

/**
 * One solid piece: lit from the upper left, in shade along its right and lower edge, with a line
 * of its own colour around it.
 */
export function solid(
  pen: Pen,
  { base, shade, line }: Tones,
  draw: (pen: Pen, color: string) => void,
  [dx, dy]: Point = [-2, -1],
) {
  const own = sheet(pen.canvas.width, pen.canvas.height);
  draw(own, shade);
  own.globalCompositeOperation = "source-atop";
  own.translate(dx, dy);
  draw(own, base);
  own.setTransform(1, 0, 0, 1, 0, 0);
  own.globalCompositeOperation = "source-over";
  ring(own, line);
  pen.drawImage(own.canvas, 0, 0);
}
