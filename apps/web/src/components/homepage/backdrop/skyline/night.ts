import { pack } from "@/components/homepage/dither";
import { haloOf, lampsApart } from "./glow";
import { paintRoad } from "./road";
import { FAR_CITY, lampPixels, SKY } from "./scene";
import type { Level, Rgb, Scene } from "./scene";

/** How much of a sign's light a wall shows. The sky shows none, so its own colour stays whole. */
const ON_WALL = 0.5;

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.75;
const AMBIENT = 0.2;
const FAR_AMBIENT = 0.26;

/** Draws the street at night, each sign as bright as `level` says. */
type NightStreet = (target: Uint32Array, level: Level) => void;

export function createNightStreet(
  scene: Scene,
  dim: ReadonlySet<number>,
  sky: (x: number, y: number) => Rgb,
): NightStreet {
  const { columns, rows, kerb, ground, surface, light, shine } = scene;
  const lamps = lampPixels(scene, dim);
  const halos = [...lamps].flatMap(([id, pixels]) =>
    lampsApart(scene, pixels).map((apart) => haloOf(scene, id, apart)),
  );
  const air = Array.from({ length: kerb * columns }, (_, at) =>
    ground[at] === SKY ? sky(at % columns, Math.floor(at / columns)) : null,
  );
  const caught = new Float32Array(columns * rows * 3);
  const still = new Uint32Array(columns * rows);
  paintRoad(still, scene, "dark");
  let shown = "";

  const paintTown = (levels: ReadonlyMap<number, number>) => {
    caught.fill(0);
    for (const { id, color, dots, bright } of halos) {
      const on = levels.get(id) ?? 0;
      if (on === 0) continue;
      for (let i = 0; i < dots.length; i++) {
        const at = dots[i] ?? 0;
        const share = ON_WALL * (bright[i] ?? 0) * on;
        for (let c = 0; c < 3; c++) {
          caught[at * 3 + c] = Math.max(caught[at * 3 + c] ?? 0, (color[c] ?? 0) * share);
        }
      }
    }
    const rgb = [0, 0, 0];
    for (let at = 0; at < kerb * columns; at++) {
      const kind = ground[at];
      const bare = air[at];
      if (bare) {
        still[at] = pack(...bare, 255);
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

  return (target, level) => {
    const levels = new Map([...lamps.keys()].map((id) => [id, level(id)]));
    const key = [...levels.values()].join(" ");
    if (key !== shown) paintTown(levels);
    shown = key;
    target.set(still);
  };
}
