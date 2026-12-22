import { cellsOf, gridOf, sampler } from "../road/light";
import type { Sampler } from "../road/light";
import { createRoad } from "../road/road";
import { LIGHT_TONES, WALL_TONES, tone } from "../road/tone";
import { mirrorTown, throwLight } from "./glow";
import { FAR_CITY, SKY } from "./layout";
import type { Street } from "./layout";

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.66;
const AMBIENT = 0.13;
const FAR_AMBIENT = 0.24;
const SKY_CATCH = 0.1;
const PAGE = 11;

const roadOf = ({ columns, rows, kerb }: Street, dark: boolean, lightAt: Sampler) =>
  createRoad({
    columns,
    rows: rows - kerb,
    middle: columns / 2,
    dark,
    lightAt: (x, y, into) => lightAt(x, y + kerb, into),
  });

export type Night = {
  readonly paint: (target: Uint32Array, level: (id: number) => number, phase: number) => void;
};

export function createNight(street: Street): Night {
  const { columns, rows, kerb, ground, surface, light, shine, veil } = street;
  const grid = gridOf(columns, rows);
  const thrown = throwLight(street, grid);
  const cells = cellsOf(grid);
  const lightAt = sampler(cells, grid);
  const paintRoad = roadOf(street, true, lightAt);
  const town = new Uint32Array(columns * kerb);
  const levels = new Float32Array(32).fill(-1);
  const caught = new Float32Array(3);

  const relight = (level: (id: number) => number) => {
    if (thrown.every(({ id }) => levels[id] === level(id))) return;
    cells.fill(0);
    for (const { id, cells: own } of thrown) {
      const on = level(id);
      levels[id] = on;
      if (on === 0) continue;
      for (let i = 0; i < cells.length; i++) cells[i] = (cells[i] ?? 0) + (own[i] ?? 0) * on;
    }
    for (let at = 0; at < town.length; at++) {
      const kind = ground[at] ?? SKY;
      lightAt(at % columns, Math.floor(at / columns), caught);
      const [cr = 0, cg = 0, cb = 0] = caught;
      if (kind === SKY) {
        const air = SKY_CATCH * (veil[at] ?? 0);
        const [r, g, b] = [PAGE + cr * air, PAGE + cg * air, PAGE + cb * air];
        town[at] = (cr + cg + cb) * air < 2 ? 0 : tone(r, g, b, 1, LIGHT_TONES);
        continue;
      }
      const [r = 0, g = 0, b = 0] = surface.subarray(at * 3, at * 3 + 3);
      const [sr = 0, sg = 0, sb = 0] = shine.subarray(at * 3, at * 3 + 3);
      const own = light[at] ?? 0;
      const shining = own === 0 ? 0 : (levels[own] ?? 0);
      const grey = (r * 0.299 + g * 0.587 + b * 0.114) * (1 - NIGHT_COLOR);
      const ambient = kind === FAR_CITY ? FAR_AMBIENT : AMBIENT;
      const bounce = (kind === FAR_CITY ? 0.45 : 0.92) / 255;
      const lit = (value: number, bounced: number, sign: number) => {
        const wall = grey + value * NIGHT_COLOR;
        return (wall * ambient + wall * bounced * bounce) * (1 - shining) + sign * shining;
      };
      town[at] = tone(lit(r, cr, sr), lit(g, cg, sg), lit(b, cb, sb), veil[at] ?? 0, WALL_TONES);
    }
  };

  return {
    paint: (target, level, phase) => {
      relight(level);
      target.set(town);
      paintRoad(target.subarray(town.length), phase);
    },
  };
}

export type Day = (target: Uint32Array, glint: number) => void;

/** The same street in daylight, in its own colours, on the page's white. */
export function createDay(street: Street): Day {
  const { columns, rows, kerb, ground, surface, light, veil } = street;
  const grid = gridOf(columns, rows);
  const paintRoad = roadOf(street, false, sampler(mirrorTown(street, grid), grid));
  return (target, glint) => {
    for (let at = 0; at < columns * kerb; at++) {
      if (ground[at] === SKY) {
        target[at] = 0;
        continue;
      }
      const pulse = (light[at] ?? 0) > 0 ? 1 + glint * 0.14 : 1;
      const [r = 0, g = 0, b = 0] = surface.subarray(at * 3, at * 3 + 3);
      const [red, green, blue] = [(r + 6) * pulse, (g + 6) * pulse, (b + 6) * pulse];
      target[at] = tone(red, green, blue, veil[at] ?? 0, WALL_TONES);
    }
    paintRoad(target.subarray(columns * kerb), 0);
  };
}
