import { effectNow } from "../../effect/settle";
import type { Ink, Paper, Plastic } from "./palette";
import { TOYS, TOY_SIZE } from "./toys";

/** How one capsule looks, whichever way it has rolled. Lengths are canvas pixels. */
export type Look = {
  readonly radius: number;
  readonly plastic: Plastic;
  readonly toy: number;
  /** How far the clear half leans to the viewer, in radians. */
  readonly lean: number;
};

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5] as const;

/** Where a tone gives way to the next at a pixel, from just over 0 to just under 1. */
export function threshold(x: number, y: number): number {
  return effectNow() === "dither" ? ((BAYER[(y % 4) * 4 + (x % 4)] ?? 0) + 0.5) / 16 : 0.5;
}

export const LIGHT = { x: -0.5, y: -0.68, z: 0.536 } as const;

/** The square a capsule of this radius is painted in, with room for its lip. */
export const spriteSize = (radius: number) => radius * 2 + 4;

function tone<T extends Ink>(tones: readonly T[], level: number, dither: number): Ink {
  const step = Math.floor(level * (tones.length - 1) + dither);
  return tones[Math.min(tones.length - 1, Math.max(0, step))] ?? 0;
}

function toyMark(toy: number, radius: number, along: number, across: number): string {
  const cell = (radius * 0.94) / TOY_SIZE;
  const column = Math.floor(across / cell + TOY_SIZE / 2);
  const row = Math.floor(TOY_SIZE / 2 - along / cell + TOY_SIZE * 0.24);
  return TOYS[toy % TOYS.length]?.[row]?.[column] ?? ".";
}

/** An open capsule's coloured half or its clear half. */
export type Half = "cup" | "dome";

/**
 * Paints a capsule as a ball cut in two: each pixel finds which half its near side belongs to, and
 * a clear pixel looks through to the toy and then to the far side. The light stays put as the
 * capsule rolls. Given a half, it paints that half alone, with nothing in it.
 */
export function paintCapsule(
  look: Look,
  angle: number,
  paper: Paper,
  out: Uint32Array,
  half?: Half,
): void {
  const { radius, plastic, lean } = look;
  const { tones } = plastic;
  const size = spriteSize(radius);
  const middle = size / 2;
  const ball = radius - 0.4;
  const upX = Math.sin(angle);
  const upY = -Math.cos(angle);
  const flat = Math.cos(lean);
  const deep = Math.sin(lean);
  const lip = radius > 15 ? 2.6 : 2;

  const covers = (x: number, y: number) => {
    const dx = x + 0.5 - middle;
    const dy = y + 0.5 - middle;
    const along = dx * upX + dy * upY;
    const reach = along > -0.8 && along < lip - 0.4 && Math.abs(lean) < 0.6 ? ball + 1 : ball;
    if (dx * dx + dy * dy > reach * reach) return false;
    if (half === undefined) return true;
    const depth = Math.sqrt(Math.max(0, ball * ball - dx * dx - dy * dy)) * deep;
    const front = along * flat + depth < lip;
    return half === "dome" ? !front : front || along * flat - depth < 1.1;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const at = y * size + x;
      if (!covers(x, y)) {
        out[at] = 0;
        continue;
      }
      const dx = x + 0.5 - middle;
      const dy = y + 0.5 - middle;
      const nx = dx / ball;
      const ny = dy / ball;
      const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
      const along = dx * upX + dy * upY;
      const across = -dx * upY + dy * upX;
      const near = along * flat + nz * ball * deep;
      const far = along * flat - nz * ball * deep;
      const dither = threshold(x, y);
      const facing = nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z;
      const mark =
        near < lip || half !== undefined ? "." : toyMark(look.toy, radius, along, across);
      const edge = !(covers(x - 1, y) && covers(x + 1, y) && covers(x, y - 1) && covers(x, y + 1));

      if (edge) {
        out[at] = near < lip || half === "cup" ? paper.outline : paper.glassOutline;
      } else if (near < -1) {
        const bounce = Math.max(0, nx * 0.6 + ny * 0.7 - 0.62) * 0.7;
        const lit = 0.3 + 0.62 * Math.max(-0.35, facing) + bounce;
        out[at] = tone(tones, lit, dither);
      } else if (near < 0) {
        out[at] = tones[0];
      } else if (near < lip) {
        out[at] = facing > 0.1 ? tones[3] : tones[2];
      } else if (mark !== ".") {
        out[at] = mark === "o" ? paper.glint : plastic.toy;
      } else if (far < 0 && half !== "dome") {
        out[at] = tone(tones, 0.42 - 0.4 * facing, dither);
      } else if (far < 1.1 && half !== "dome") {
        out[at] = tones[2];
      } else {
        out[at] = tone(paper.glass, 0.1 + nz * 1.05, dither);
      }

      if (!edge && isGlint(nx, ny, radius)) out[at] = paper.glint;
    }
  }
}

/** The window the light comes from: a curved pane and a small one under it. */
function isGlint(nx: number, ny: number, radius: number): boolean {
  const reach = Math.hypot(nx, ny);
  const turn = Math.atan2(ny, nx);
  const width = 1.7 / radius;
  if (Math.abs(reach - 0.72) > width) return false;
  return (turn > -2.62 && turn < -1.95) || (turn > -2.98 && turn < -2.8);
}
