import { bayer, pack } from "@/components/homepage/dither";
import { CELL } from "./glow";
import type { Glow, Thrown } from "./glow";
import { ROAD, SKY } from "./layout";
import type { Street } from "./layout";
import { SIGNS } from "./plate";

const STEPS = 9;
const step = (value: number, limit: number) =>
  Math.min(255, Math.round((Math.floor((value / 255) * STEPS + limit) * 255) / STEPS));

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.55;
const AMBIENT = 0.13;
const SKY_CATCH = 0.2;

export type Night = {
  readonly paint: (target: Uint32Array, level: (id: number) => number) => void;
};

export function createNight(street: Street, grid: Glow, thrown: readonly Thrown[]): Night {
  const { columns, rows, ground, surface, light, shine, quiet } = street;
  const cells = new Float32Array(grid.columns * grid.rows * 3);
  return {
    paint: (target, level) => {
      cells.fill(0);
      const levels = new Float32Array(32);
      for (const { id, cells: own } of thrown) {
        const on = level(id);
        levels[id] = on;
        if (on === 0) continue;
        for (let i = 0; i < cells.length; i++) cells[i] = (cells[i] ?? 0) + (own[i] ?? 0) * on;
      }
      const rgb = [0, 0, 0];
      for (let y = 0; y < rows; y++) {
        const gy = Math.max(0, y / CELL - 0.5);
        const top = Math.floor(gy);
        const fy = gy - top;
        for (let x = 0; x < columns; x++) {
          const at = y * columns + x;
          const gx = Math.max(0, x / CELL - 0.5);
          const left = Math.floor(gx);
          const fx = gx - left;
          const cell = (top * grid.columns + left) * 3;
          const below = cell + grid.columns * 3;
          const kind = ground[at];
          const own = light[at] ?? 0;
          const shining = own === 0 ? 0 : (levels[own] ?? 0);
          const hush = 0.14 + 0.86 * (quiet[at] ?? 1);
          const grey =
            ((surface[at * 3] ?? 0) * 0.3 +
              (surface[at * 3 + 1] ?? 0) * 0.59 +
              (surface[at * 3 + 2] ?? 0) * 0.11) *
            (1 - NIGHT_COLOR);
          const limit = bayer(x, y);
          for (let c = 0; c < 3; c++) {
            const caught =
              ((cells[cell + c] ?? 0) * (1 - fx) + (cells[cell + 3 + c] ?? 0) * fx) * (1 - fy) +
              ((cells[below + c] ?? 0) * (1 - fx) + (cells[below + 3 + c] ?? 0) * fx) * fy;
            const wall = kind === SKY ? 0 : grey + (surface[at * 3 + c] ?? 0) * NIGHT_COLOR;
            const lit =
              kind === SKY
                ? caught * SKY_CATCH
                : wall * AMBIENT + (wall / 255) * caught + (kind === ROAD ? caught * 0.22 : 0);
            const value = lit * (1 - shining) + (shine[at * 3 + c] ?? 0) * shining;
            rgb[c] = step(value * hush, limit);
          }
          const [r = 0, g = 0, b = 0] = rgb;
          target[at] = r + g + b === 0 ? 0 : pack(r, g, b, 255);
        }
      }
    },
  };
}

const DAY_COLOR = 0.22;
const DAY_LIFT = 0.5;
const ROAD_LIFT = 0.74;

/** The same street in daylight, on the page's white: pale walls, and signs in their own colours. */
export function paintDay(street: Street, target: Uint32Array) {
  const { columns, ground, surface, light, shine, quiet } = street;
  for (const [at, kind] of ground.entries()) {
    if (kind === SKY) {
      target[at] = 0;
      continue;
    }
    const limit = bayer(at % columns, Math.floor(at / columns));
    const own = light[at] ?? 0;
    const sign = own > 0 && own <= SIGNS;
    const lift = kind === ROAD ? ROAD_LIFT : DAY_LIFT;
    const hush = 1 - 0.93 * (1 - (quiet[at] ?? 1));
    const grey =
      (surface[at * 3] ?? 0) * 0.3 +
      (surface[at * 3 + 1] ?? 0) * 0.59 +
      (surface[at * 3 + 2] ?? 0) * 0.11;
    const [r = 0, g = 0, b = 0] = [0, 1, 2].map((c) => {
      const wall = grey + ((surface[at * 3 + c] ?? 0) - grey) * DAY_COLOR;
      const value = sign ? Math.min(255, shine[at * 3 + c] ?? 0) : wall + (255 - wall) * lift;
      return step(255 - (255 - value) * hush, limit);
    });
    target[at] = r + g + b === 765 ? 0 : pack(r, g, b, 255);
  }
}
