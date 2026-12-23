import { effectNow } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import type { Paper, Plastic } from "./palette";
import { blocky, rampOf, rungAt } from "./shade";
import { TOYS, TOY_SIZE } from "./toys";

/** How one capsule looks, whichever way it has rolled. Lengths are canvas pixels. */
export type Look = {
  readonly radius: number;
  readonly plastic: Plastic;
  readonly toy: number;
  /** How far the clear half leans to the viewer, in radians. */
  readonly lean: number;
};

const LIGHT = { x: -0.5, y: -0.68, z: 0.536 } as const;

/** The square a capsule of this radius is painted in, with room for its lip. */
export const spriteSize = (radius: number) => radius * 2 + 4;

/** How squarely a surface that leans this way faces the light, from -1 to 1. */
export function facing(nx: number, ny: number): number {
  const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
  return nx * LIGHT.x + ny * LIGHT.y + nz * LIGHT.z;
}

/** The light on a ball at every dot of its square: on its near side, inside its far side, and in
    its clear half. */
type Shading = {
  readonly near: Uint8Array;
  readonly far: Uint8Array;
  readonly glass: Uint8Array;
};

const shadings = new Map<string, Shading>();
/** From this radius on, a ball has room for the zoom's wider blocks. */
const BIG = 16;

/** The light stays put as a ball rolls, so it is worked out once for each size. */
function shadingOf(radius: number): Shading {
  const key = `${effectNow()} ${radius}`;
  const known = shadings.get(key);
  if (known) return known;
  const size = spriteSize(radius);
  const ball = radius - 0.4;
  // Moves the ball's middle to a corner of the effect's grid, so that its blocks lie evenly on it.
  const shift = 32 - size / 2;
  const widest = radius < BIG ? 2 : 4;
  const spread = (tones: number, light: (nx: number, ny: number) => number) => {
    const field: Field = (x, y) => {
      const nx = (x + 0.5 - 32) / ball;
      const ny = (y + 0.5 - 32) / ball;
      const out = Math.max(1, Math.hypot(nx, ny));
      return light(nx / out, ny / out);
    };
    return Uint8Array.from({ length: size * size }, (_, at) => {
      const x = (at % size) + shift;
      const y = Math.floor(at / size) + shift;
      return rungAt(blocky(field, x, y, widest), x, y, tones - 1);
    });
  };
  const made: Shading = {
    near: spread(4, (nx, ny) => {
      const bounce = Math.max(0, nx * 0.6 + ny * 0.7 - 0.62) * 0.7;
      return 0.3 + 0.62 * Math.max(-0.35, facing(nx, ny)) + bounce;
    }),
    far: spread(4, (nx, ny) => 0.42 - 0.4 * facing(nx, ny)),
    glass: spread(3, (nx, ny) => 0.1 + Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny)) * 1.05),
  };
  shadings.set(key, made);
  return made;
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
  const shading = shadingOf(radius);
  const ramp = rampOf(tones);
  const glass = rampOf(paper.glass);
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
      const mark =
        near < lip || half !== undefined ? "." : toyMark(look.toy, radius, along, across);
      const edge = !(covers(x - 1, y) && covers(x + 1, y) && covers(x, y - 1) && covers(x, y + 1));

      if (edge) {
        out[at] = near < lip || half === "cup" ? paper.outline : paper.glassOutline;
      } else if (near < -1) {
        out[at] = ramp[shading.near[at] ?? 0] ?? 0;
      } else if (near < 0) {
        out[at] = tones[0];
      } else if (near < lip) {
        out[at] = facing(nx, ny) > 0.1 ? tones[3] : tones[2];
      } else if (mark !== ".") {
        out[at] = mark === "o" ? paper.glint : plastic.toy;
      } else if (far < 0 && half !== "dome") {
        out[at] = ramp[shading.far[at] ?? 0] ?? 0;
      } else if (far < 1.1 && half !== "dome") {
        out[at] = tones[2];
      } else {
        out[at] = glass[shading.glass[at] ?? 0] ?? 0;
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
