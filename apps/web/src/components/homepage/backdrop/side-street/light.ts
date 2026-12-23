import { effectNow } from "@/components/homepage/effect/settle";
import type { Pen } from "../train/pixels";
import type { Lit } from "./front";
import type { Street } from "./layout";
import { settleShine } from "./shine";
import type { Part, Rgb, Shine } from "./shine";

/** Light spreads softly, so it is worked out on a grid this many dots coarser. */
const CELL = 2;
/** How much longer the light lies on the road than its source is tall. */
const STRETCH = 1.25;
/** The light keeps its strength this far from the walls, then fades over this many dots. */
const NEAR = 22;
const FAR = 32;
/** How much of the white is taken out of the light, so each pool keeps its colour. */
const PURE = 0.45;
/** Light weaker than this is lost on the ground, so it stays black between the pools. */
const LOST = 0.16;
const BRIGHT = 1.12;
/** How many full tones the ground's light has. */
const TONES = 3;

/** The zoom and the bands draw large flat patches, where a smooth change of colour would show. */
const isFlat = () => effectNow() === "zoom" || effectNow() === "bands";

type Grid = { readonly columns: number; readonly rows: number; readonly cells: Float32Array };

const gridOf = (columns: number, rows: number): Grid => ({
  columns,
  rows,
  cells: new Float32Array(columns * rows * 3),
});

function smear(
  from: Float32Array,
  to: Float32Array,
  [length, step]: readonly [length: number, step: number],
  [lines, lineStep]: readonly [lines: number, lineStep: number],
  reach: number,
) {
  for (let line = 0; line < lines; line++) {
    for (let c = 0; c < 3; c++) {
      const start = line * lineStep + c;
      let sum = 0;
      for (let i = -reach; i < length; i++) {
        if (i + reach < length) sum += from[start + (i + reach) * step] ?? 0;
        if (i - reach - 1 >= 0) sum -= from[start + (i - reach - 1) * step] ?? 0;
        if (i >= 0) to[start + i * step] = sum / (reach * 2 + 1);
      }
    }
  }
}

function blurred({ columns, rows, cells }: Grid, across: number, down: number): Grid {
  let from = Float32Array.from(cells);
  let to = new Float32Array(cells.length);
  for (let pass = 0; pass < 3; pass++) {
    smear(from, to, [columns, 3], [rows, columns * 3], across);
    [from, to] = [to, from];
    smear(from, to, [rows, columns * 3], [columns, 3], down);
    [from, to] = [to, from];
  }
  return { columns, rows, cells: from };
}

/** The lit parts of the drawn street, the row at the walls' foot first. */
function sourceOf(pen: Pen, { width, foot, window }: Street, lights: readonly Lit[]): Grid {
  const top = window.bottom;
  const source = gridOf(Math.ceil(width / CELL) + 1, Math.ceil((foot - top) / CELL) + 1);
  const { data } = pen.getImageData(0, top, width, foot - top);
  for (const { x, y, w, h, power } of lights) {
    for (let row = Math.max(top, y); row < Math.min(foot, y + h); row++) {
      for (let column = Math.max(0, x); column < Math.min(width, x + w); column++) {
        const from = ((row - top) * width + column) * 4;
        const to =
          (Math.floor((foot - 1 - row) / CELL) * source.columns + Math.floor(column / CELL)) * 3;
        for (let c = 0; c < 3; c++) {
          const value = ((data[from + c] ?? 0) / 255) ** 1.6;
          source.cells[to + c] = (source.cells[to + c] ?? 0) + (value * power) / CELL ** 2;
        }
      }
    }
  }
  return source;
}

/** Reads a field between its cells. */
function at({ columns, rows, cells }: Grid, x: number, y: number, c: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [dx, dy] = [x - left, y - top];
  const cell = (column: number, row: number) =>
    row >= rows ? 0 : (cells[(row * columns + Math.min(columns - 1, column)) * 3 + c] ?? 0);
  const upper = cell(left, top) * (1 - dx) + cell(left + 1, top) * dx;
  const lower = cell(left, top + 1) * (1 - dx) + cell(left + 1, top + 1) * dx;
  return upper * (1 - dy) + lower * dy;
}

/** What the lit shops throw on the ground in front of them, from the walls' foot down. */
function groundLight(source: Grid, rows: number, kerb: number): Grid {
  // Flat patches of light have no room for detail.
  const near = isFlat() ? blurred(source, 4, 3) : blurred(source, 2, 1);
  const far = blurred(source, 11, 5);
  const wide = blurred(source, 24, 24);
  const ground = gridOf(source.columns, rows);
  for (let row = 0; row < rows; row++) {
    const mirrored = row / STRETCH + 2;
    const down = row * CELL;
    const fall = Math.exp(-Math.max(0, down - NEAR) / FAR);
    // Slabs are dull and only catch a glow. The road is wet, and gives back what stands over it.
    const soft = down < kerb ? 1 : Math.min(0.9, 0.1 + (down - kerb) / 70);
    for (let column = 0; column < source.columns; column++) {
      for (let c = 0; c < 3; c++) {
        const mirror =
          at(near, column, mirrored, c) * (1 - soft) + at(far, column, mirrored, c) * soft;
        ground.cells[(row * source.columns + column) * 3 + c] =
          (mirror * 0.9 + at(wide, column, 16, c) * 0.25) * fall;
      }
    }
  }
  return ground;
}

/** A steady stand-in for chance, from 0 to 1. */
const chance = (x: number, y: number) => {
  const wave = Math.sin(x * 127.1 + y * 311.7) * 43_758.5;
  return wave - Math.floor(wave);
};

/** Slow bumps from 0 to 1, a cell of them to a whole number. */
function bumps(x: number, y: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [dx, dy] = [ease(x - left), ease(y - top)];
  const upper = chance(left, top) * (1 - dx) + chance(left + 1, top) * dx;
  const lower = chance(left, top + 1) * (1 - dx) + chance(left + 1, top + 1) * dx;
  return upper * (1 - dy) + lower * dy;
}

/** How many colours the flat patches choose from around the wheel, and how full each can be. */
const WHEEL = 24;
const FULLNESS = 4;

/** Where a colour lies on the wheel, from 0 to 6: red at 0, green at 2, blue at 4. */
function turnOf([r, g, b]: Rgb, most: number, range: number): number {
  if (most === r) return (g - b) / range + 6;
  return most === g ? (b - r) / range + 2 : (r - g) / range + 4;
}

/** The nearest of a set of clean colours, a little fuller than the light, so a patch is one colour. */
function nearestInk(light: Rgb): Rgb {
  const most = Math.max(...light);
  const range = Math.max(1e-6, most - Math.min(...light));
  const full = Math.min(1, Math.round((range / most) * 1.25 * FULLNESS) / FULLNESS);
  const spoke = (Math.round((turnOf(light, most, range) / 6) * WHEEL) / WHEEL) * 6;
  const channel = (spot: number) => {
    const away = Math.abs(((spoke - spot + 9) % 6) - 3);
    return 1 - full * Math.max(0, Math.min(1, away - 1));
  };
  return [channel(0), channel(2), channel(4)];
}

/** Takes some of the white out of a light, and gives it a new strength. */
function purer(light: Rgb, share: number, strength: (most: number) => number): Rgb {
  const [most, least] = [Math.max(...light), Math.min(...light) * share];
  const to = (channel: number) => (channel - least) / Math.max(1e-6, most - least);
  const pure: Rgb = [to(light[0]), to(light[1]), to(light[2])];
  const [r, g, b] = isFlat() ? nearestInk(pure) : pure;
  const power = strength(most);
  return [r * power, g * power, b * power];
}

const read = (grid: Grid, x: number, y: number): Rgb => [
  at(grid, x, y, 0),
  at(grid, x, y, 1),
  at(grid, x, y, 2),
];

/** How high the shops' light climbs, and how far the sign's own light reaches around it. */
const CLIMB = 190;
const HALO = 46;
const PAPER: Rgb = [1, 0.88, 0.66];
const BLUE: Rgb = [0.12, 0.4, 1];
/** The blue foot of the tall sign. */
const FOOTING = 34;

function haloOf({ x: left, y: top, w, h }: Part, x: number, y: number): number {
  const beside = Math.max(0, left - x, x - left - w);
  const over = Math.max(0, top - y, y - top - h);
  return Math.max(0, 1 - Math.hypot(beside, over) / HALO) ** 2;
}

/** Lights a part of the walls over the shops: colour climbs from every lit front, and the tall sign
    stands in its own glow. */
export function glowOver(pen: Pen, street: Street, lights: readonly Lit[], sign: Part | undefined) {
  const { window } = street;
  const source = sourceOf(pen, street, lights);
  const fronts = blurred(source, 14, Math.ceil(source.rows / 2));
  const shine: Shine = (x, y) => {
    const high = Math.max(0, 1 - (window.bottom - y) / CLIMB) ** 2;
    const climbing = purer(
      read(fronts, Math.max(0, x / CELL), source.rows / 2),
      0.8,
      (most) => Math.min(1, most * 3) * high,
    );
    const halo = sign ? haloOf(sign, x, y) : 0;
    // The two would mix to purple, so the stronger one has the wall.
    if (!sign || halo <= Math.max(...climbing)) return climbing;
    const [r, g, b] = y < sign.y + sign.h - FOOTING ? PAPER : BLUE;
    return [r * halo, g * halo, b * halo];
  };
  return ({ x: left, y: top, w, h }: Part) => {
    const image = pen.getImageData(left, top, w, h);
    const { data } = image;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        for (const [c, light] of settleShine(shine, left + x, top + y, 2).entries())
          data[i + c] = (data[i + c] ?? 0) + 150 * light;
      }
    }
    pen.putImageData(image, left, top);
  };
}

/** Lights the painted ground: what is under the light shows its own colour, the rest stays dark. */
export function lightGround(pen: Pen, street: Street, lights: readonly Lit[]) {
  const { width, height, foot, road } = street;
  const deep = height - foot;
  const water = road + 2 - foot;
  const ground = groundLight(
    sourceOf(pen, street, lights),
    Math.ceil(deep / CELL) + 2,
    road - foot,
  );
  const shineAt = (x: number, y: number) =>
    purer(
      read(ground, Math.max(0, x / CELL), y / CELL),
      PURE,
      (most) => Math.min(1, Math.max(0, (Math.sqrt(most) - LOST) / (1 - LOST)) * BRIGHT) ** 2,
    );
  const dry: Shine = (x, y) => shineAt(x, Math.min(water - 1, y));
  const wet: Shine = (x, y) => {
    const row = Math.max(water, y);
    return shineAt(x + (bumps(x / 16, row / 7) - 0.5) * 12, row);
  };
  const image = pen.getImageData(0, foot, width, deep);
  const { data } = image;
  for (let y = 0; y < deep; y++) {
    const isWet = y >= water;
    for (let x = 0; x < width; x++) {
      const given = settleShine(isWet ? wet : dry, x, y, TONES);
      const i = (y * width + x) * 4;
      for (const [c, light] of given.entries()) {
        const own = data[i + c] ?? 0;
        data[i + c] = isWet
          ? own * (0.3 + light * 1.7) + 235 * light
          : own * (0.34 + light * 1.9) + 40 * light;
      }
    }
  }
  pen.putImageData(image, 0, foot);
}
