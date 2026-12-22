import { pack } from "@/components/homepage/dither";
import { haloOf, lampsApart } from "./rings";
import { mirrorLights } from "./road";
import type { Block } from "./road";
import { FAR_CITY, lampPixels, ROAD, SKY } from "./scene";
import type { Level, Scene } from "./scene";

/** What a wall gets from each ring of a light, from the nearest ring out. */
const ON_WALL = [0, 1.15, 0.7, 0.4, 0.18] as const;
/** And what the bare air shows of it. */
const IN_AIR = [0, 0.4, 0.24, 0.13, 0.06] as const;

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.6;
const AMBIENT = 0.14;
const FAR_AMBIENT = 0.26;

/** The road is this bright where it is painted, from 0 to 1. */
const PAINT = 0.4;
const TAR = pack(9, 9, 10, 255);

/** How far a block of the road slides sideways now, in dots. */
type Sway = (block: Block) => number;

export type Night = {
  readonly paint: (target: Uint32Array, level: Level, sway?: Sway) => void;
};

export function createNight(scene: Scene, fade: Float32Array, dim: ReadonlySet<number>): Night {
  const { columns, rows, kerb, ground, surface, light, shine } = scene;
  const lamps = lampPixels(scene, dim);
  const halos = [...lamps].flatMap(([id, pixels]) =>
    lampsApart(scene, pixels).map((apart) => haloOf(scene, id, apart)),
  );
  const blocks = mirrorLights(scene, lamps);
  const caught = new Float32Array(columns * rows * 3);
  const still = new Uint32Array(columns * rows);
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
          const own = (color[c] ?? 0) * share;
          const other = caught[at * 3 + c] ?? 0;
          // Two lights add up less than fully, so a wall between them stays a colour, not white.
          caught[at * 3 + c] = Math.max(own, other) + Math.min(own, other) * 0.45;
        }
      }
    }
    const rgb = [0, 0, 0];
    for (const [at, kind] of ground.entries()) {
      if (kind === ROAD) {
        still[at] = TAR;
        continue;
      }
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

  /** Wet tar mirrors the neon. The crossing's paint takes the same colour, paler and brighter. */
  const paintRoad = (target: Uint32Array, levels: ReadonlyMap<number, number>, sway?: Sway) => {
    const bytes = new Uint8ClampedArray(target.buffer, target.byteOffset, target.byteLength);
    for (const block of blocks) {
      const share = block.tone * (levels.get(block.id) ?? 0);
      const slide = sway?.(block) ?? 0;
      const from = Math.max(0, block.left + slide);
      const to = Math.min(columns - 1, block.right + slide);
      for (let y = block.top; y < block.bottom; y++) {
        for (let at = y * columns + from; at <= y * columns + to; at++) {
          for (let c = 0; c < 3; c++) {
            const own = (block.color[c] ?? 0) * share;
            bytes[at * 4 + c] = block.core ? own : Math.max(own, bytes[at * 4 + c] ?? 0);
          }
        }
      }
    }
    for (let at = kerb * columns; at < target.length; at++) {
      const paint = (surface[at * 3] ?? 0) / 255;
      if (paint < PAINT) continue;
      const most = Math.max(bytes[at * 4] ?? 0, bytes[at * 4 + 1] ?? 0, bytes[at * 4 + 2] ?? 0);
      for (let c = 0; c < 3; c++) {
        const own = bytes[at * 4 + c] ?? 0;
        bytes[at * 4 + c] = paint * (42 + own * 0.8 + most * 0.45);
      }
    }
  };

  return {
    paint: (target, level, sway) => {
      const levels = new Map([...lamps.keys()].map((id) => [id, level(id)]));
      const key = [...levels.values()].join(" ");
      if (key !== shown) paintStill(levels);
      shown = key;
      target.set(still);
      paintRoad(target, levels, sway);
    },
  };
}
