export type Pen = CanvasRenderingContext2D;

export function sheet(width: number, height: number): Pen {
  const canvas = document.createElement("canvas");
  return sized(canvas, width, height);
}

export function sized(canvas: HTMLCanvasElement, width: number, height: number): Pen {
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const pen = canvas.getContext("2d");
  if (!pen) throw new Error("This browser has no 2D canvas");
  return pen;
}

export function box(pen: Pen, color: string, x: number, y: number, w: number, h: number) {
  pen.fillStyle = color;
  pen.fillRect(x, y, w, h);
}

/** A one-pixel line with hard steps. */
export function line(pen: Pen, color: string, from: Point, to: Point) {
  const steps = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]), 1);
  pen.fillStyle = color;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    pen.fillRect(
      Math.round(from[0] + (to[0] - from[0]) * t),
      Math.round(from[1] + (to[1] - from[1]) * t),
      1,
      1,
    );
  }
}

export type Point = readonly [x: number, y: number];

/** Draws rows of letters, each letter a colour. A letter without a colour stays clear. */
export function stamp(
  pen: Pen,
  rows: readonly string[],
  colors: Readonly<Record<string, string>>,
  x: number,
  y: number,
) {
  for (const [dy, row] of rows.entries()) {
    for (let dx = 0; dx < row.length; dx++) {
      const color = colors[row.charAt(dx)];
      if (color) box(pen, color, x + dx, y + dy, 1, 1);
    }
  }
}

/** A repeatable stream of numbers from 0 to 1, so a drawing comes out the same every time. */
export function seeded(seed: number): () => number {
  let state = seed * 7919 + 1;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}
