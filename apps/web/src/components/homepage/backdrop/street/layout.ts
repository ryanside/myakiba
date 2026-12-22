import { LIGHTS, PHOTO_COLUMNS, PHOTO_ROWS, WINDOW_LIGHT, windowShine } from "./plate";
import type { Plate } from "./plate";

type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** What the street has to fit, in its own pixels. */
export type Fit = {
  readonly columns: number;
  readonly rows: number;
  /** The app window's top edge. */
  readonly ledge: number;
  /** The lines of words, which the street keeps quiet behind. */
  readonly words: readonly Box[];
};

export type Street = Fit & {
  /** 0 is sky, 1 is city, 2 is road, 3 is the far roofs. */
  readonly ground: Uint8Array;
  readonly surface: Float32Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
  /** How much of the street is left behind the words, from 0 to 1. */
  readonly quiet: Float32Array;
  /** The row the road starts on. */
  readonly kerb: number;
};

export const SKY = 0;
const CITY = 1;
export const ROAD = 2;
export const FAR = 3;

/** Photo columns: the tower's block ends at one, the white block begins at the other. */
const TOWER_END = 270;
const BLOCK_START = 282;
/** The photo row of the street's edge, and the one the app window's top stands at. */
const KERB = 253;
const NARROW = 200;

type Place = (column: number) => number;

/** The photo column that stands at each column of the page, or -1 between the two blocks. */
function placeBlocks(columns: number): Place {
  if (columns < NARROW) {
    const first = Math.round(222 - columns / 2);
    return (column) => first + column;
  }
  const middle = columns / 2;
  const towerEnd = Math.round(middle - Math.min(middle * 0.48, 96));
  const blockStart = Math.max(
    Math.round(middle + Math.min(middle * 0.3, 62)),
    columns - (PHOTO_COLUMNS - BLOCK_START),
  );
  return (column) => {
    if (column < towerEnd) return Math.max(0, TOWER_END - towerEnd + column);
    if (column >= blockStart) return Math.min(PHOTO_COLUMNS - 1, BLOCK_START + column - blockStart);
    return -1;
  };
}

/** A steady stand-in for chance, so the far roofs are the same on every visit. */
const chance = (n: number) => {
  const wave = Math.sin(n * 127.1 + 11.7) * 43_758.545;
  return wave - Math.floor(wave);
};

type Roof = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly seed: number;
};

/** The low far end of the street, seen between the two blocks. */
function farRoofs(columns: number): readonly Roof[] {
  const roofs: Roof[] = [];
  let left = 0;
  for (let seed = 1; left < columns; seed++) {
    const right = left + 9 + Math.floor(chance(seed) * 15);
    roofs.push({ left, right, top: 88 + Math.floor(chance(seed + 50) * 15), seed });
    left = right;
  }
  return roofs;
}

const smooth = (t: number) => {
  const held = Math.min(1, Math.max(0, t));
  return held * held * (3 - 2 * held);
};

const HUSH_REACH = 15;

/** 0 on the words, 1 clear of them. */
function quietAt(x: number, y: number, words: readonly Box[]): number {
  let nearest = HUSH_REACH;
  for (const box of words) {
    const aside = Math.max(0, box.left - x, x - box.right);
    const above = Math.max(0, box.top - y, y - box.bottom);
    nearest = Math.min(nearest, Math.hypot(aside, above));
  }
  return smooth(nearest / HUSH_REACH);
}

const HORIZON = KERB - 20;

function roadTone(column: number, photoRow: number, columns: number, end: number): number {
  const depth = photoRow - HORIZON;
  const across = (column - columns / 2) / depth;
  const near = end - photoRow;
  const crossing = near < Math.min(30, end - KERB - 7) && near > 5;
  const bar = across * 4.2;
  if (crossing && bar - Math.floor(bar) < 0.5) return 205;
  if (photoRow < KERB + 2) return 150;
  return 74;
}

export function layOut(plate: Plate, fit: Fit): Street {
  const { columns, rows, ledge, words } = fit;
  const size = columns * rows;
  const ground = new Uint8Array(size);
  const surface = new Float32Array(size * 3);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  const quiet = new Float32Array(size);
  const photoColumn = placeBlocks(columns);
  const roofs = farRoofs(columns);
  const ledgeRow = columns < NARROW ? 84 : 106;
  const rise = ledgeRow - ledge;
  const end = rows + rise;

  const set = (at: number, kind: number, tone: number) => {
    ground[at] = kind;
    surface.fill(tone, at * 3, at * 3 + 3);
  };

  for (let x = 0; x < columns; x++) {
    const from = photoColumn(x);
    const roof = roofs.find(({ left, right }) => x >= left && x < right);
    for (let y = 0; y < rows; y++) {
      const at = y * columns + x;
      const row = y + rise;
      quiet[at] = quietAt(x, y, words);

      if (row >= KERB) {
        set(at, ROAD, roadTone(x, row, columns, end));
        continue;
      }
      if (row < 0 || row >= PHOTO_ROWS) continue;
      if (from >= 0) {
        const source = row * PHOTO_COLUMNS + from;
        if (plate.city[source] === 0) continue;
        ground[at] = CITY;
        light[at] = plate.light[source] ?? 0;
        for (let c = 0; c < 3; c++) {
          surface[at * 3 + c] = plate.surface[source * 3 + c] ?? 0;
          shine[at * 3 + c] = plate.shine[source * 3 + c] ?? 0;
        }
        continue;
      }
      if (!roof || row < roof.top) continue;
      const [column, floor] = [x - roof.left, row - roof.top];
      const storey = roof.seed * 40 + Math.floor(floor / 5);
      const pane = column % 3 > 0 && floor % 5 > 2 && x < roof.right - 1;
      const reach = (column - 1) / (roof.right - roof.left);
      const opens = chance(storey + 9) * 0.6;
      set(at, FAR, chance(roof.seed) < 0.6 ? 212 : 176);
      if (!pane || chance(storey) > 0.5 || reach < opens || reach > opens + 0.5) continue;
      light[at] = WINDOW_LIGHT;
      for (let c = 0; c < 3; c++)
        shine[at * 3 + c] = windowShine(c, 0.42 + chance(storey + 3) * 0.3);
    }
  }
  return { ...fit, ground, surface, light, shine, quiet, kerb: KERB - rise };
}

export const lightIds = Array.from({ length: LIGHTS - 1 }, (_, i) => i + 1);
