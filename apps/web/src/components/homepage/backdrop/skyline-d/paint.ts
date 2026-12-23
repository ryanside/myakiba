import { pack } from "@/components/homepage/dither";
import type { Street } from "./layout";
import { createNightStreet } from "./night";
import type { NightStreet } from "./night";
import { BEACON_LIGHT, WINDOW_LIGHT } from "./plate";
import { createRoad } from "./road";
import { FAR_CITY, lampPixels, ROAD, SKY } from "./scene";
import { skyByDay } from "./sky";
import { paintTraffic, paintTrain } from "./traffic";

export type Day = (target: Uint32Array, phase: number, glint: number) => void;

/** Windows, shop fronts, lamps and floodlit walls. They shine, but light nothing around them. */
const DIM = new Set([WINDOW_LIGHT, BEACON_LIGHT, 3, 16, 17, 18, 20]);

/** The corner at night in flat colours, with its signs lying in the wet road. */
export function createNight(street: Street): NightStreet {
  const paint = createNightStreet(street, street.skyQuiet, DIM);
  return (target, level, phase) => {
    paint(target, level, phase);
    if (phase < 0) return;
    paintTrain(street, target, phase, true);
    paintTraffic(street, target, phase, true);
  };
}

const AIR = [190, 218, 246] as const;
/** The far town stands behind a little daylight. */
const DISTANCE = 0.14;
const GLINTS = 3;

/** The corner in daylight: true flat colours, a clear sky, and the signs in a road of black tar. */
export function createDay(street: Street): Day {
  const { columns, rows, ground, light, ledge, words } = street;
  const surface = street.surface.map((value, i) =>
    ground[Math.floor(i / 3)] === FAR_CITY
      ? value * (1 - DISTANCE) + (AIR[i % 3] ?? 0) * DISTANCE
      : Math.min(255, value * 1.03 + 6),
  );
  const top = Math.max(0, words.bottom + 3);
  const skyAt = skyByDay(columns, top, Math.max(top + 20, ledge + 6));
  const sky = Uint32Array.from(ground, (kind, at) =>
    kind === SKY ? skyAt(at % columns, Math.floor(at / columns)) : 0,
  );
  const road = createRoad(street, lampPixels(street, DIM), "light");
  const still = new Uint32Array(columns * rows);
  let shown = -1;

  const paintTown = (glint: number) => {
    for (const [at, kind] of ground.entries()) {
      if (kind === ROAD) continue;
      if (kind === SKY) {
        still[at] = sky[at] ?? 0;
        continue;
      }
      const lift = (light[at] ?? 0) > 0 ? 1 + glint * 0.14 : 1;
      const tone = (c: number) => Math.min(255, Math.round((surface[at * 3 + c] ?? 0) * lift));
      still[at] = pack(tone(0), tone(1), tone(2), 255);
    }
  };

  return (target, phase, glint) => {
    const step = Math.round(glint * GLINTS) / GLINTS;
    if (step !== shown) paintTown(step);
    shown = step;
    target.set(still);
    road(target, () => 1, phase);
    if (phase < 0) return;
    paintTrain(street, target, phase, false);
    paintTraffic(street, target, phase, false);
  };
}
