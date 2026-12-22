import { MID_COLUMNS, MID_ROWS, PHOTO_COLUMNS, PHOTO_ROWS } from "./plate";
import type { SkylineAssets } from "./plate";

/** What the street has to fit, in its own pixels. */
export type Fit = {
  readonly columns: number;
  readonly rows: number;
  /** The app window's top edge. */
  readonly ledge: number;
  readonly words: { readonly top: number; readonly bottom: number; readonly half: number };
};

export type Street = Fit & {
  /** What stands at each pixel: one of the kinds below. */
  readonly ground: Uint8Array;
  readonly surface: Float32Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
  /** How much of the street is left, from 0 to 1: it thins out behind the words and towards the top. */
  readonly veil: Float32Array;
  /** The row the road starts on. */
  readonly kerb: number;
};

export const SKY = 0;
export const CITY = 1;
/** The town between the two blocks. */
export const FAR_CITY = 2;

/** Photo columns: the tower's block ends at one, the white block begins at the other. */
const TOWER_END = 365;
const BLOCK_START = 376;
/** The photo row of the street's edge. */
const KERB = 336;
/** The photo row that stands at the app window's top. */
const LEDGE = 141;
const NARROW = 247;
const NARROW_LEDGE = 112;
/** The least road worth having. A picture that leaves less moves up a little. */
const ROAD_ROWS = 64;

type Placement = {
  readonly photoColumn: (column: number) => number;
  readonly gapLeft: number;
  readonly gapRight: number;
};

function placeBlocks(columns: number): Placement {
  if (columns < NARROW) {
    const first = Math.round(296 - columns / 2);
    return { photoColumn: (column) => first + column, gapLeft: 0, gapRight: 0 };
  }
  const middle = columns / 2;
  const gapLeft = Math.min(TOWER_END, Math.round(middle - Math.min(middle * 0.5, 139)));
  const gapRight = Math.max(
    Math.round(middle + Math.min(middle * 0.3, 83)),
    columns - (PHOTO_COLUMNS - BLOCK_START),
  );
  return {
    photoColumn: (column) => {
      if (column < gapLeft) return Math.max(0, TOWER_END - gapLeft + column);
      if (column < gapRight) return -1;
      return Math.min(PHOTO_COLUMNS - 1, BLOCK_START + column - gapRight);
    },
    gapLeft,
    gapRight,
  };
}

const smooth = (t: number) => {
  const held = Math.min(1, Math.max(0, t));
  return held * held * (3 - 2 * held);
};

export function layOut({ core, far }: SkylineAssets, fit: Fit): Street {
  const { columns, rows, ledge, words } = fit;
  const size = columns * rows;
  const ground = new Uint8Array(size);
  const surface = new Float32Array(size * 3);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  const veil = new Float32Array(size);

  const { photoColumn, gapLeft, gapRight } = placeBlocks(columns);
  const seated = (columns < NARROW ? NARROW_LEDGE : LEDGE) - ledge;
  const rise = Math.max(seated, Math.min(seated + 20, KERB + ROAD_ROWS - rows));
  const kerb = Math.min(rows, KERB - rise);

  const span = gapRight - gapLeft + 28;
  const farHeight = Math.max(72, Math.min(MID_ROWS, Math.round(span * 0.46)));
  const farTop = Math.max(words.bottom + 5, ledge - Math.round(farHeight * 0.76));

  for (let x = 0; x < columns; x++) {
    const from = photoColumn(x);
    const edge =
      gapRight === 0 ? 1 : smooth(x < gapRight ? (gapLeft - x) / 14 : (x - gapRight) / 40);
    const beside = x >= gapLeft - 14 && x < gapRight + 14 && gapRight > gapLeft;
    for (let y = 0; y < kerb; y++) {
      const at = y * columns + x;
      const row = y + rise;
      const aside = Math.max(0, Math.abs(x - columns / 2) - words.half);
      const above = Math.max(0, words.top - y, y - words.bottom);
      const quiet = 0.08 + 0.92 * smooth(Math.hypot(aside / 61, above / 29));
      veil[at] = quiet * (0.12 + 0.88 * smooth(y / 62));

      const source = from >= 0 && row >= 0 && row < PHOTO_ROWS ? row * PHOTO_COLUMNS + from : -1;
      if (source >= 0 && core.city[source] === 1) {
        ground[at] = CITY;
        veil[at] = (veil[at] ?? 0) * edge;
        light[at] = core.light[source] ?? 0;
        for (let c = 0; c < 3; c++) {
          surface[at * 3 + c] = core.surface[source * 3 + c] ?? 0;
          shine[at * 3 + c] = core.shine[source * 3 + c] ?? 0;
        }
        continue;
      }

      if (!beside || y < farTop) continue;
      const farColumn = Math.floor(((x - gapLeft + 14) / span) * MID_COLUMNS);
      const farRow = Math.floor(((y - farTop) / farHeight) * MID_ROWS);
      const turned = farRow % (MID_ROWS * 2);
      const farAt = Math.min(turned, MID_ROWS * 2 - 1 - turned) * MID_COLUMNS + farColumn;
      if (far.city[farAt] !== 1) continue;
      ground[at] = FAR_CITY;
      light[at] = far.light[farAt] ?? 0;
      for (let c = 0; c < 3; c++) {
        surface[at * 3 + c] = far.surface[farAt * 3 + c] ?? 0;
        shine[at * 3 + c] = far.shine[farAt * 3 + c] ?? 0;
      }
    }
  }

  return { ...fit, ground, surface, light, shine, veil, kerb };
}
