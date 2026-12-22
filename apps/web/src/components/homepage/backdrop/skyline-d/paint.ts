import { pack } from "@/components/homepage/dither";
import { layRoad } from "./crossing";
import { mirrorByDay } from "./day";
import type { Street } from "./layout";
import { createNight as createStreetNight } from "./night";
import { BEACON_LIGHT, WINDOW_LIGHT } from "./plate";
import { FAR_CITY, ROAD, SKY } from "./scene";
import { skyEdges } from "./sky";
import { paintTraffic, paintTrain } from "./traffic";

export type Night = {
  readonly paint: (target: Uint32Array, level: (id: number) => number, phase: number) => void;
};

export type Day = (target: Uint32Array, phase: number, glint: number) => void;

/** Windows, lamps and floodlit walls. They shine, but light nothing around them. */
const DIM = new Set([WINDOW_LIGHT, BEACON_LIGHT, 3, 16, 17, 18]);

const STEPS = 4;

/** The corner at night in flat colours. The neon in the road breathes by a dot. */
export function createNight(laid: Street): Night {
  const street = layRoad(laid, { tar: 58, kerb: 128, bar: 205 });
  const fade = laid.skyQuiet.map((share, at) =>
    laid.ground[at] === SKY ? Math.round(share * STEPS) / STEPS : 1,
  );
  const night = createStreetNight(street, fade, DIM);
  return {
    paint: (target, level, phase) => {
      const moves = phase >= 0;
      night.paint(
        target,
        level,
        moves
          ? ({ top, id }) => Math.round(Math.sin(phase * 1.1 + top * 0.7 + id) * 0.9)
          : undefined,
      );
      if (!moves) return;
      paintTrain(laid, target, phase, true);
      paintTraffic(laid, target, phase, true);
    },
  };
}

const AIR = [190, 218, 246] as const;
/** The far town stands behind a little daylight. */
const DISTANCE = 0.14;
/** What a building's shadow leaves of the road's red, green and blue. */
const SHADE = [0.86, 0.875, 0.91] as const;
const GLINTS = 3;

/** The corner in daylight: true flat colours, a sky in three tones, and the signs pale in the road. */
export function createDay(laid: Street): Day {
  const { columns, ground, light, roadShadow, ledge, words } = laid;
  const street = layRoad(laid, { tar: 150, kerb: 198, bar: 244 });
  const { surface } = street;
  const top = Math.max(0, words.bottom + 3);
  const tones = skyEdges(columns, top, Math.max(top + 20, ledge + 6));
  for (const [i, value] of surface.entries()) {
    const at = Math.floor(i / 3);
    const c = i % 3;
    const kind = ground[at];
    if (kind === ROAD) {
      const cool = value + (c === 2 && value < 200 ? 7 : 0);
      surface[i] = cool * ((roadShadow[at] ?? 0) > 0.3 ? (SHADE[c] ?? 1) : 1);
    } else if (kind === FAR_CITY) {
      surface[i] = value * (1 - DISTANCE) + (AIR[c] ?? 0) * DISTANCE;
    } else surface[i] = Math.min(255, value * 1.03 + 6);
  }
  const mirror = mirrorByDay(street, DIM, 0.3);
  const still = new Uint32Array(ground.length);
  let shown = -1;

  const paintStill = (glint: number) => {
    for (const [at, kind] of ground.entries()) {
      if (kind === SKY) {
        const row = Math.floor(at / columns);
        still[at] = tones.findLast(({ edge }) => row >= (edge[at % columns] ?? 0))?.color ?? 0;
        continue;
      }
      const lift = (light[at] ?? 0) > 0 ? 1 + glint * 0.14 : 1;
      const tone = (c: number) => Math.min(255, Math.round((surface[at * 3 + c] ?? 0) * lift));
      still[at] = pack(tone(0), tone(1), tone(2), 255);
    }
    mirror(still);
  };

  return (target, phase, glint) => {
    const step = Math.round(glint * GLINTS) / GLINTS;
    if (step !== shown) paintStill(step);
    shown = step;
    target.set(still);
    if (phase < 0) return;
    paintTrain(laid, target, phase, false);
    paintTraffic(laid, target, phase, false);
  };
}
