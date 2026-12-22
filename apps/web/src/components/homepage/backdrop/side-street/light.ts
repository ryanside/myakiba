import type { Pen } from "../train/pixels";
import type { Lit } from "./front";
import type { Street } from "./layout";

/** Light spreads softly, so it is worked out on a grid this many dots coarser. */
const CELL = 2;
/** How much longer the light lies on the road than its source is tall. */
const STRETCH = 1.25;
/** The light keeps its strength this far from the walls, then fades over this many dots. */
const NEAR = 22;
const FAR = 32;
/** How much of the white is taken out of the light, so each pool keeps its colour. */
const PURE = 0.45;
/** How many fine tones the ground is drawn in. */
const TONES = 20;

type Field = { readonly columns: number; readonly rows: number; readonly cells: Float32Array };

const fieldOf = (columns: number, rows: number): Field => ({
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

function blurred({ columns, rows, cells }: Field, across: number, down: number): Field {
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
function sourceOf(pen: Pen, { width, foot, window }: Street, lights: readonly Lit[]): Field {
  const top = window.bottom;
  const source = fieldOf(Math.ceil(width / CELL) + 1, Math.ceil((foot - top) / CELL) + 1);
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
function at({ columns, rows, cells }: Field, x: number, y: number, c: number): number {
  const [left, top] = [Math.floor(x), Math.floor(y)];
  const [dx, dy] = [x - left, y - top];
  const cell = (column: number, row: number) =>
    row >= rows ? 0 : (cells[(row * columns + Math.min(columns - 1, column)) * 3 + c] ?? 0);
  const upper = cell(left, top) * (1 - dx) + cell(left + 1, top) * dx;
  const lower = cell(left, top + 1) * (1 - dx) + cell(left + 1, top + 1) * dx;
  return upper * (1 - dy) + lower * dy;
}

/** What the lit shops throw on the ground in front of them, from the walls' foot down. */
function groundLight(source: Field, rows: number, kerb: number): Field {
  const near = blurred(source, 2, 1);
  const far = blurred(source, 11, 5);
  const wide = blurred(source, 24, 24);
  const ground = fieldOf(source.columns, rows);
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

/** Lights the painted ground: what is under the light shows its own colour, the rest stays dark. */
export function lightGround(pen: Pen, street: Street, lights: readonly Lit[]) {
  const { width, height, foot, road } = street;
  const deep = height - foot;
  const ground = groundLight(
    sourceOf(pen, street, lights),
    Math.ceil(deep / CELL) + 2,
    road - foot,
  );
  const image = pen.getImageData(0, foot, width, deep);
  const { data } = image;
  for (let y = 0; y < deep; y++) {
    const wet = y + foot >= road + 2;
    for (let x = 0; x < width; x++) {
      const drift = wet ? (bumps(x / 11, y / 3) - 0.5) * 5 : 0;
      const across = Math.max(0, x / CELL + drift);
      const light = [0, 1, 2].map((c) => at(ground, across, y / CELL, c));
      const most = Math.max(...light);
      const tone = (Math.round(Math.sqrt(Math.min(1, most)) * TONES) / TONES) ** 2;
      const least = Math.min(...light) * PURE;
      const i = (y * width + x) * 4;
      for (let c = 0; c < 3; c++) {
        const own = data[i + c] ?? 0;
        const hue = most > 0 ? ((light[c] ?? 0) - least) / (most - least) : 0;
        const given = hue * tone;
        data[i + c] = wet
          ? own * (0.3 + given * 1.7) + 235 * given
          : own * (0.34 + given * 1.9) + 40 * given;
      }
    }
  }
  pen.putImageData(image, 0, foot);
}
