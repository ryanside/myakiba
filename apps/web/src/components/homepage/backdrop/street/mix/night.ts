import { pack } from "@/components/homepage/dither";
import { haloOf, lampsApart } from "./rings";
import { eachLit, mirrorLights } from "./road";
import type { Step } from "./road";
import { FAR_CITY, lampPixels, ROAD, SKY } from "./scene";
import type { Level, Scene } from "./scene";

/** What a wall gets from each ring of a light, from the nearest ring out. */
const ON_WALL = [0, 0.24, 0.1] as const;
/** And what the bare air shows of it. */
const IN_AIR = [0, 0.36, 0.15] as const;

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.75;
const AMBIENT = 0.2;
const FAR_AMBIENT = 0.26;

/** The road is this bright where it is painted, from 0 to 1. */
const PAINT = 0.7;
const TAR = [9, 9, 10] as const;
const KERB = 34;
/** The crossing's white in the dark, and how much of a light it gives back. */
const WHITE = 138;
const GIVES = 0.8;

/** How far a step of a reflection opens or closes now, in dots. */
type Breath = (step: Step) => number;

export type Night = {
  readonly paint: (target: Uint32Array, level: Level, breath?: Breath) => void;
};

export function createNight(scene: Scene, fade: Float32Array, dim: ReadonlySet<number>): Night {
  const { columns, rows, kerb, ground, surface, light, shine } = scene;
  const lamps = lampPixels(scene, dim);
  const halos = [...lamps].flatMap(([id, pixels]) =>
    lampsApart(scene, pixels).map((apart) => haloOf(scene, id, apart)),
  );
  const steps = mirrorLights(scene, lamps);
  const caught = new Float32Array(columns * rows * 3);
  const still = new Uint32Array(columns * rows);
  const wet = new Float32Array(columns * Math.max(0, rows - kerb) * 3);
  const first = kerb * columns;
  let shown = "";

  const paintStill = (levels: ReadonlyMap<number, number>) => {
    caught.fill(0);
    for (const { id, color, power, left, top, width, rings } of halos) {
      const on = (levels.get(id) ?? 0) * power;
      if (on === 0) continue;
      for (const [i, ring] of rings.entries()) {
        if (ring === 0) continue;
        const at = (top + Math.floor(i / width)) * columns + left + (i % width);
        const share = ((ground[at] === SKY ? IN_AIR : ON_WALL)[ring] ?? 0) * on;
        for (let c = 0; c < 3; c++) {
          caught[at * 3 + c] = Math.max(caught[at * 3 + c] ?? 0, (color[c] ?? 0) * share);
        }
      }
    }
    const rgb = [0, 0, 0];
    for (const [at, kind] of ground.entries()) {
      if (kind === ROAD) continue;
      const hush = fade[at] ?? 1;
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
        const lit =
          kind === SKY
            ? glow
            : wall * (kind === FAR_CITY ? FAR_AMBIENT : AMBIENT) + (wall / 255) * glow;
        const value = lit * (1 - on) + (shine[at * 3 + c] ?? 0) * on;
        rgb[c] = Math.min(255, Math.round(value * hush));
      }
      const [r = 0, g = 0, b = 0] = rgb;
      still[at] = r + g + b < 6 ? 0 : pack(r, g, b, 255);
    }
  };

  /** Dark, wet tar with a few lights in it. The crossing stays white, tinted where a light runs. */
  const paintRoad = (target: Uint32Array, levels: ReadonlyMap<number, number>, breath?: Breath) => {
    wet.fill(0);
    const lit = steps.flatMap((step) => {
      const on = levels.get(step.id) ?? 0;
      return on === 0 ? [] : [{ ...step, tone: step.tone * on }];
    });
    eachLit(
      lit,
      columns,
      (at, color, tone) => {
        const i = (at - first) * 3;
        for (let c = 0; c < 3; c++) wet[i + c] = Math.max(wet[i + c] ?? 0, (color[c] ?? 0) * tone);
      },
      breath,
    );
    for (let at = first; at < target.length; at++) {
      const i = (at - first) * 3;
      const tone = (surface[at * 3] ?? 0) / 255;
      const base = at < first + columns * 2 ? KERB : 0;
      const shade = (c: number) => {
        const own = wet[i + c] ?? 0;
        if (tone > PAINT) return Math.min(255, Math.round(WHITE + own * GIVES));
        return Math.min(255, Math.round((TAR[c] ?? 0) + base + own * 0.94));
      };
      target[at] = pack(shade(0), shade(1), shade(2), 255);
    }
  };

  return {
    paint: (target, level, breath) => {
      const levels = new Map([...lamps.keys()].map((id) => [id, level(id)]));
      const key = [...levels.values()].join(" ");
      if (key !== shown) paintStill(levels);
      shown = key;
      target.set(still);
      paintRoad(target, levels, breath);
    },
  };
}
