import { hex } from "../crossing/sprite";
import type { Rgb } from "../crossing/sprite";
import { sized } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { DYES } from "./palette";
import type { DyeName } from "./palette";

/** A stuffed shape. Units are the plush's own radius, and its middle is 0, 0. */
export type Part = {
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [across: number, down: number];
  /** Radians, clockwise. */
  readonly lean?: number;
  readonly dye: DyeName;
  /** An ear that comes to a point at its top. */
  readonly pointed?: boolean;
  /** A patch sewn onto the shape under it, so no seam runs around it. */
  readonly patch?: boolean;
};

/** A stitched detail, in whole pixels: an eye, a nose, a cheek. */
export type Stitch = {
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [across: number, down: number];
  readonly color: string;
  /** Too small to show on a small plush. */
  readonly fine?: boolean;
};

export type Pattern = { readonly parts: readonly Part[]; readonly stitches: readonly Stitch[] };

export type Sprite = { readonly canvas: HTMLCanvasElement; readonly middle: number };

const REACH = 1.5;
/** The smallest plush that shows its finest stitches. */
const FINE = 14;
const LIGHT = [-0.3, -0.72, 0.62] as const;

type Hit = { readonly part: number; readonly lit: number };

type Turned = { readonly sin: number; readonly cos: number };
const turnedBy = (angle: number): Turned => ({ sin: Math.sin(angle), cos: Math.cos(angle) });

/** How brightly the part shows at a point, or nothing where the point is outside it. */
function litAt(part: Part, lean: Turned, turn: Turned, x: number, y: number): number | undefined {
  const dx = x - part.at[0];
  const dy = y - part.at[1];
  const u = (dx * lean.cos + dy * lean.sin) / part.size[0];
  const v = (dy * lean.cos - dx * lean.sin) / part.size[1];
  if (part.pointed) {
    const half = Math.min(1, (v + 1.08) * 0.62);
    return Math.abs(v) > 1 || Math.abs(u) > half ? undefined : 0.75 - Math.max(0, u) * 0.55;
  }
  const far = u * u + v * v;
  if (far > 1) return undefined;
  const nx = u * lean.cos - v * lean.sin;
  const ny = v * lean.cos + u * lean.sin;
  const outX = nx * turn.cos - ny * turn.sin;
  const outY = ny * turn.cos + nx * turn.sin;
  return outX * LIGHT[0] + outY * LIGHT[1] + Math.sqrt(1 - far) * LIGHT[2];
}

function toneOf(lit: number): 0 | 1 | 2 {
  if (lit > 0.86) return 0;
  return lit > 0.16 ? 1 : 2;
}

/** Sews a plush at a size and an angle. The lamp stays above it however it lies. */
export function sew(pattern: Pattern, radius: number, angle = 0): Sprite {
  const middle = Math.ceil(radius * REACH);
  const side = middle * 2 + 1;
  const pen = sized(document.createElement("canvas"), side, side);
  const image = pen.createImageData(side, side);
  const turn = turnedBy(angle);
  const leans = pattern.parts.map((part) => turnedBy(part.lean ?? 0));
  const inks = pattern.parts.map((part) => DYES[part.dye].map(hex));

  const hits = Array.from({ length: side * side }, (_, i): Hit | undefined => {
    const px = ((i % side) - middle) / radius;
    const py = (Math.floor(i / side) - middle) / radius;
    const x = px * turn.cos + py * turn.sin;
    const y = py * turn.cos - px * turn.sin;
    for (let part = pattern.parts.length - 1; part >= 0; part--) {
      const piece = pattern.parts[part];
      const lean = leans[part];
      if (!piece || !lean) continue;
      const lit = litAt(piece, lean, turn, x, y);
      if (lit !== undefined) return { part, lit };
    }
    return undefined;
  });
  const hitAt = (x: number, y: number) =>
    x < 0 || y < 0 || x >= side || y >= side ? undefined : hits[y * side + x];
  const isSeam = (hit: Hit, beside: Hit | undefined) =>
    beside !== undefined && beside.part > hit.part && pattern.parts[beside.part]?.patch !== true;

  for (let y = 0; y < side; y++) {
    for (let x = 0; x < side; x++) {
      const hit = hitAt(x, y);
      const around = [hitAt(x, y - 1), hitAt(x - 1, y), hitAt(x + 1, y), hitAt(x, y + 1)];
      const from = hit ?? around.find((beside) => beside !== undefined);
      if (!from) continue;
      const ink = inks[from.part];
      const seam = hit && around.some((beside) => isSeam(hit, beside));
      const color: Rgb | undefined = hit ? ink?.[seam ? 2 : toneOf(hit.lit)] : ink?.[3];
      if (color) image.data.set([...color, 255], (y * side + x) * 4);
    }
  }
  pen.putImageData(image, 0, 0);
  for (const stitch of pattern.stitches) {
    if (!stitch.fine || radius >= FINE) stitchOn(pen, stitch, radius, middle, turn);
  }
  return { canvas: pen.canvas, middle };
}

function stitchOn(pen: Pen, stitch: Stitch, radius: number, middle: number, turn: Turned) {
  const [x, y] = stitch.at;
  const wide = Math.max(1, Math.round(stitch.size[0] * radius));
  const across = x === 0 && wide % 2 === 0 ? wide + 1 : wide;
  const down = Math.max(1, Math.round(stitch.size[1] * radius));
  const outX = Math.round((x * turn.cos - y * turn.sin) * radius);
  const outY = Math.round((y * turn.cos + x * turn.sin) * radius);
  const left = outX > 0 ? Math.floor((across - 1) / 2) : Math.floor(across / 2);
  pen.fillStyle = stitch.color;
  pen.fillRect(middle + outX - left, middle + outY - Math.floor(down / 2), across, down);
}

/** Puts a plush down with its middle at `x`, `y`. */
export function place(pen: Pen, { canvas, middle }: Sprite, x: number, y: number) {
  pen.drawImage(canvas, Math.round(x) - middle, Math.round(y) - middle);
}
