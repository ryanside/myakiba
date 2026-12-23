import { pack } from "@/components/homepage/dither";
import { haloOf, lampsApart } from "./glow";
import { createRoad } from "./road";
import { FAR_CITY, lampPixels, SKY } from "./scene";
import type { Level, Scene } from "./scene";

/** What a wall shows of a sign's light, and what the bare air does. */
const ON_WALL = 0.5;
const IN_AIR = 0.5;

/** The page's own black, which the light in the air fades into. */
const PAGE = 10;

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.75;
const AMBIENT = 0.2;
const FAR_AMBIENT = 0.26;

/** Draws the street at night. A `phase` below 0 stands still. */
export type NightStreet = (target: Uint32Array, level: Level, phase: number) => void;

export function createNightStreet(
  scene: Scene,
  quiet: Float32Array,
  dim: ReadonlySet<number>,
): NightStreet {
  const { columns, rows, kerb, ground, surface, light, shine } = scene;
  const lamps = lampPixels(scene, dim);
  const halos = [...lamps].flatMap(([id, pixels]) =>
    lampsApart(scene, pixels).map((apart) => haloOf(scene, id, apart, quiet)),
  );
  const road = createRoad(scene, lamps, "dark");
  const caught = new Float32Array(columns * rows * 3);
  const still = new Uint32Array(columns * rows);
  let shown = "";

  const paintTown = (levels: ReadonlyMap<number, number>) => {
    caught.fill(0);
    for (const { id, color, dots, bright } of halos) {
      const on = levels.get(id) ?? 0;
      if (on === 0) continue;
      for (let i = 0; i < dots.length; i++) {
        const at = dots[i] ?? 0;
        const share = (ground[at] === SKY ? IN_AIR : ON_WALL) * (bright[i] ?? 0) * on;
        for (let c = 0; c < 3; c++) {
          caught[at * 3 + c] = Math.max(caught[at * 3 + c] ?? 0, (color[c] ?? 0) * share);
        }
      }
    }
    const rgb = [0, 0, 0];
    for (let at = 0; at < kerb * columns; at++) {
      const kind = ground[at];
      if (kind === SKY) {
        const air = (c: number) => Math.round(PAGE + (caught[at * 3 + c] ?? 0) * (1 - PAGE / 255));
        still[at] = pack(air(0), air(1), air(2), 255);
        continue;
      }
      const own = light[at] ?? 0;
      const on = own === 0 ? 0 : (levels.get(own) ?? 1);
      const grey =
        ((surface[at * 3] ?? 0) * 0.3 +
          (surface[at * 3 + 1] ?? 0) * 0.59 +
          (surface[at * 3 + 2] ?? 0) * 0.11) *
        (1 - NIGHT_COLOR);
      for (let c = 0; c < 3; c++) {
        const glow = caught[at * 3 + c] ?? 0;
        const wall = grey + (surface[at * 3 + c] ?? 0) * NIGHT_COLOR;
        const lit = wall * (kind === FAR_CITY ? FAR_AMBIENT : AMBIENT) + (wall / 255) * glow;
        rgb[c] = Math.min(255, Math.round(lit * (1 - on) + (shine[at * 3 + c] ?? 0) * on));
      }
      const [r = 0, g = 0, b = 0] = rgb;
      still[at] = r + g + b < 6 ? 0 : pack(r, g, b, 255);
    }
  };

  return (target, level, phase) => {
    const levels = new Map([...lamps.keys()].map((id) => [id, level(id)]));
    const key = [...levels.values()].join(" ");
    if (key !== shown) paintTown(levels);
    shown = key;
    target.set(still);
    road(target, (id) => levels.get(id) ?? 0, phase);
  };
}
