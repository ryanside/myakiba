import { bayer, pack } from "@/components/homepage/dither";
import { CELL } from "./glow";
import type { Glow, Thrown } from "./glow";
import { FAR, ROAD, SKY } from "./layout";
import type { Street } from "./layout";
import { LIGHTS, SIGNS } from "./plate";

type Hour = "night" | "day";

export type Painter = {
  readonly paint: (target: Uint32Array, hour: Hour, level: (id: number) => number) => void;
};

const STEPS = 9;
const step = (value: number, limit: number) =>
  Math.min(255, Math.max(0, Math.round((Math.floor((value / 255) * STEPS + limit) * 255) / STEPS)));

/** How much of the daylight colour a wall keeps at night, and how bright it is unlit. */
const NIGHT_COLOR = 0.6;
const AMBIENT = 0.16;
const SKY_CATCH = 0.24;

/** How far the morning's mist lifts everything toward the page's white. */
const MIST = 0.18;
const HIGH_MIST = 0.5;
/** What the morning sky takes from white just above the roofs. */
const SKY_BLUE = [92, 42, 6] as const;
const HALO = 1.15;
const ROOM_BY_DAY = 0.2;
/** Light too weak to see, which a dither would turn into loose dots. */
const FAINT = 16;

type Look = {
  readonly wall: (
    color: number,
    grey: number,
    caught: number,
    most: number,
    high: number,
  ) => number;
  readonly sky: (caught: number) => number;
  readonly lamp: (shine: number) => number;
  readonly sign: (shine: number) => number;
  readonly road: (
    tone: number,
    caught: number,
    most: number,
    mirrored: number,
    near: number,
  ) => number;
  readonly hush: (value: number, quiet: number) => number;
};

/** A coloured light on white can only take the other colours away. */
const tint = (caught: number, most: number) =>
  Math.max(0.12, 1 - (HALO * Math.max(0, most - caught - FAINT)) / 255);

const LOOKS = {
  night: {
    wall: (color, grey, caught) => {
      const wall = grey * (1 - NIGHT_COLOR) + color * NIGHT_COLOR;
      return wall * AMBIENT + (wall / 255) * caught;
    },
    sky: (caught) => Math.max(0, caught - FAINT) * SKY_CATCH,
    lamp: (shine) => shine,
    sign: (shine) => shine,
    road: (tone, caught, _most, mirrored, near) =>
      tone * 0.1 + (tone / 255) * caught * 0.5 + mirrored * (0.5 - 0.28 * near),
    hush: (value, quiet) => value * (0.1 + 0.9 * quiet),
  },
  day: {
    wall: (color, _grey, caught, most, high) => {
      const sunlit = 255 * (color / 255) ** 0.8;
      return (
        (sunlit + (255 - sunlit) * (MIST + HIGH_MIST * high)) * (0.75 + 0.25 * tint(caught, most)) +
        caught * 0.12
      );
    },
    sky: () => 255,
    lamp: (shine) => shine + (255 - shine) * 0.42,
    sign: (shine) => shine + Math.max(0, 255 - shine) * 0.1,
    road: (tone, caught, most, mirrored, near) => {
      const wet = 0.62 - 0.3 * near;
      return (212 + tone * 0.2) * (1 - wet) * (0.5 + 0.5 * tint(caught, most)) + mirrored * wet;
    },
    hush: (value, quiet) => 255 - (255 - value) * (0.05 + 0.95 * quiet),
  },
} satisfies Record<Hour, Look>;

/** The street as its lights leave it. Signs are the light at night, and the wet road holds them. */
export function createPainter(street: Street, grid: Glow, thrown: readonly Thrown[]): Painter {
  const { columns, rows, ground, surface, light, shine, quiet, kerb, ledge } = street;
  const cells = new Float32Array(grid.columns * grid.rows * 3);
  const scene = new Float32Array(columns * rows * 3);

  const gather = (hour: Hour, level: (id: number) => number) => {
    const levels = new Float32Array(LIGHTS);
    cells.fill(0);
    for (const { id, cells: own } of thrown) {
      const on = level(id);
      levels[id] = on;
      const thrownOn = id > SIGNS && hour === "day" ? on * ROOM_BY_DAY : on;
      if (thrownOn === 0) continue;
      for (let i = 0; i < cells.length; i++) cells[i] = (cells[i] ?? 0) + (own[i] ?? 0) * thrownOn;
    }
    return levels;
  };

  /** The street upside down, drawn out and broken by the wet asphalt. */
  const mirrorAt = (x: number, y: number, c: number) => {
    const depth = y - kerb;
    const wave = Math.round(Math.sin(y * 1.9) * (0.4 + depth * 0.035));
    const column = Math.min(columns - 1, Math.max(0, x + wave));
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const row = Math.max(0, Math.round(kerb - 1 - depth * 1.5 - i * (1 + depth * 0.06)));
      sum += scene[(row * columns + column) * 3 + c] ?? 0;
    }
    return sum / 4;
  };

  return {
    paint: (target, hour, level) => {
      const look: Look = LOOKS[hour];
      const levels = gather(hour, level);
      const caught = [0, 0, 0];
      const rgb = [0, 0, 0];
      const blank = hour === "night" ? 0 : 765;
      for (let y = 0; y < rows; y++) {
        const gy = Math.max(0, y / CELL - 0.5);
        const top = Math.floor(gy);
        const fy = gy - top;
        const near = Math.min(1, Math.max(0, (y - kerb) / Math.max(1, rows - kerb)));
        const low = Math.min(1, Math.max(0, 1 - (ledge - y) / 62)) ** 1.4;
        const high = Math.min(1, Math.max(0, (ledge - 38 - y) / 60));
        for (let x = 0; x < columns; x++) {
          const at = y * columns + x;
          const gx = Math.max(0, x / CELL - 0.5);
          const left = Math.floor(gx);
          const fx = gx - left;
          const cell = (top * grid.columns + left) * 3;
          const below = cell + grid.columns * 3;
          for (let c = 0; c < 3; c++) {
            caught[c] =
              ((cells[cell + c] ?? 0) * (1 - fx) + (cells[cell + 3 + c] ?? 0) * fx) * (1 - fy) +
              ((cells[below + c] ?? 0) * (1 - fx) + (cells[below + 3 + c] ?? 0) * fx) * fy;
          }
          const most = Math.max(caught[0] ?? 0, caught[1] ?? 0, caught[2] ?? 0);
          const kind = ground[at];
          const shining = levels[light[at] ?? 0] ?? 0;
          const grey =
            (surface[at * 3] ?? 0) * 0.3 +
            (surface[at * 3 + 1] ?? 0) * 0.59 +
            (surface[at * 3 + 2] ?? 0) * 0.11;
          const limit = kind === FAR && hour === "day" ? 0.5 : bayer(x, y);
          for (let c = 0; c < 3; c++) {
            const own = surface[at * 3 + c] ?? 0;
            const here = caught[c] ?? 0;
            let value: number;
            if (kind === SKY) value = look.sky(here);
            else if (kind === ROAD) value = look.road(own, here, most, mirrorAt(x, y, c), near);
            else value = look.wall(own, grey, here, most, high);
            if (shining > 0) {
              const lamp = shine[at * 3 + c] ?? 0;
              const lit = (light[at] ?? 0) > SIGNS ? look.lamp(lamp) : look.sign(lamp);
              value = value * (1 - shining) + lit * shining;
            }
            scene[at * 3 + c] = value;
            rgb[c] = step(look.hush(value, quiet[at] ?? 1), limit);
            if (kind === SKY && hour === "day") {
              const haze = Math.floor(low * 5 + limit) / 5;
              const halo = step(255 * tint(here, most), limit) / 255;
              rgb[c] = Math.round((255 - (SKY_BLUE[c] ?? 0) * haze) * halo);
            }
          }
          const [r = 0, g = 0, b = 0] = rgb;
          target[at] = r + g + b === blank ? 0 : pack(r, g, b, 255);
        }
      }
    },
  };
}
