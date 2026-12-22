import { pack } from "@/components/homepage/dither";
import { mirrorLights } from "./road";
import { lampPixels, ROAD, SKY } from "./scene";
import type { Rgb, Scene } from "./scene";

const WHITE = 255;

const lift = (value: number, by: number) => value + (WHITE - value) * by;

/** Sun on the road washes a reflection out this far. */
const PALE = 0.45;

/** Draws the lights' reflections on a dry, sunlit road: the same blocks, paler. */
export function mirrorByDay(
  scene: Scene,
  dim: ReadonlySet<number>,
  strength: number,
): (target: Uint32Array) => void {
  const { columns, surface } = scene;
  const blocks = mirrorLights(scene, lampPixels(scene, dim));
  return (target) => {
    for (const { top, bottom, left, right, color, tone } of blocks) {
      const share = tone * strength;
      for (let y = top; y < bottom; y++) {
        for (let x = Math.max(0, left); x <= Math.min(columns - 1, right); x++) {
          const at = y * columns + x;
          const shine = (surface[at * 3] ?? 0) >= PAINT ? share * 0.4 : share;
          const mix = (c: number) =>
            Math.round(
              (surface[at * 3 + c] ?? 0) * (1 - shine) + lift(color[c] ?? 0, PALE) * shine,
            );
          target[at] = pack(mix(0), mix(1), mix(2), 255);
        }
      }
    }
  };
}

/** By day the crossing's white is brighter than this, and the tar is not. */
const PAINT = 225;

const DAY_COLOR = 0.22;
const DAY_LIFT = 0.5;
const ROAD_LIFT = 0.74;
/** The street in daylight, on the page's white: pale flat walls, and signs in their own colours. */
export function paintDay(
  scene: Scene,
  fade: Float32Array,
  signs: number,
  dim: ReadonlySet<number>,
  target: Uint32Array,
) {
  const { ground, light, shine } = scene;
  const surface = Float32Array.from(scene.surface);
  for (const [at, kind] of ground.entries()) {
    if (kind === SKY) {
      target[at] = 0;
      continue;
    }
    const own = light[at] ?? 0;
    const color: Rgb = [surface[at * 3] ?? 0, surface[at * 3 + 1] ?? 0, surface[at * 3 + 2] ?? 0];
    const grey = color[0] * 0.3 + color[1] * 0.59 + color[2] * 0.11;
    const hush = 1 - 0.93 * (1 - (fade[at] ?? 1));
    for (const [c, value] of color.entries()) {
      const wall = lift(grey + (value - grey) * DAY_COLOR, kind === ROAD ? ROAD_LIFT : DAY_LIFT);
      const flat = own > 0 && own <= signs ? Math.min(WHITE, shine[at * 3 + c] ?? 0) : wall;
      surface[at * 3 + c] = WHITE - (WHITE - flat) * hush;
    }
    const [r = 0, g = 0, b = 0] = surface.subarray(at * 3, at * 3 + 3);
    target[at] = pack(Math.round(r), Math.round(g), Math.round(b), 255);
  }
  mirrorByDay({ ...scene, surface }, dim, 0.55)(target);
}
