import { pack } from "@/components/homepage/dither";
import { eachLit, mirrorLights } from "./road";
import { lampPixels } from "./scene";
import type { Scene } from "./scene";

const WHITE = 255;

const lift = (value: number, by: number) => value + (WHITE - value) * by;

/** Sun on the road washes a reflection out this far. */
const PALE = 0.45;

/** Draws the lights' reflections on a dry, sunlit road: the same columns, faint and pale. */
export function mirrorByDay(
  scene: Scene,
  dim: ReadonlySet<number>,
  strength: number,
): (target: Uint32Array) => void {
  const { columns, surface } = scene;
  const steps = mirrorLights(scene, lampPixels(scene, dim));
  return (target) => {
    eachLit(steps, columns, (at, color, tone) => {
      const share = tone * strength;
      const mix = (c: number) =>
        Math.round((surface[at * 3 + c] ?? 0) * (1 - share) + lift(color[c] ?? 0, PALE) * share);
      target[at] = pack(mix(0), mix(1), mix(2), 255);
    });
  };
}
