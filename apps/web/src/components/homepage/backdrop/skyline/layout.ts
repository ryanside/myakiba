import { MID_COLUMNS, MID_ROWS, PHOTO_COLUMNS, PHOTO_ROWS } from "./plate";
import type { SkylineAssets, Theme } from "./plate";
import { CITY, FAR_CITY, ROAD } from "./scene";

export type Fit = {
  readonly columns: number;
  readonly rows: number;
  readonly ledge: number;
  readonly words: { readonly top: number; readonly bottom: number; readonly half: number };
};

type Viaduct = {
  readonly left: number;
  readonly right: number;
  readonly row: number;
};

export type Street = Fit & {
  /** 0 sky, 1 foreground city, 2 road, 3 mid-distance real skyline. */
  readonly ground: Uint8Array;
  readonly surface: Float32Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
  /** 0 behind hero text, 1 away from text (keeps the signs' light out from behind the words). */
  readonly skyQuiet: Float32Array;
  readonly kerb: number;
  readonly viaduct: Viaduct;
};

/** Clean architectural right edge of Mulan + full billboard #14, and left edge of right block. */
const TOWER_END = 274;
const BLOCK_START = 282;
const KERB = 252;
const NARROW = 185;

type Placement = {
  readonly photoColumn: (column: number) => number;
  readonly gapLeft: number;
  readonly gapRight: number;
};

function placeBlocks(columns: number): Placement {
  if (columns < NARROW) {
    // On phones, frame the iconic SEGA -> Mulan -> Anime billboards -> Daikokuya crown cleanly
    const first = Math.round(234 - columns / 2);
    return {
      photoColumn: (column) => Math.min(PHOTO_COLUMNS - 1, Math.max(0, first + column)),
      gapLeft: 0,
      gapRight: 0,
    };
  }
  const middle = columns / 2;
  const towerEnd = Math.min(TOWER_END, Math.round(middle - Math.min(middle * 0.45, 108)));
  const blockStart = Math.max(
    Math.round(middle + Math.min(middle * 0.4, 92)),
    columns - (PHOTO_COLUMNS - BLOCK_START),
  );
  return {
    photoColumn: (column) => {
      if (column < towerEnd) return Math.max(0, TOWER_END - towerEnd + column);
      if (column >= blockStart) {
        return Math.min(PHOTO_COLUMNS - 1, BLOCK_START + column - blockStart);
      }
      return -1;
    },
    gapLeft: towerEnd,
    gapRight: blockStart,
  };
}

const smooth = (t: number) => {
  const held = Math.min(1, Math.max(0, t));
  return held * held * (3 - 2 * held);
};

function ledgeRowFor(columns: number): number {
  if (columns < NARROW) return 66;
  if (columns > 350) return 96;
  return 100;
}

export function layOut(assets: SkylineAssets, fit: Fit, theme: Theme): Street {
  const { columns, rows, ledge, words } = fit;
  const size = columns * rows;
  const ground = new Uint8Array(size);
  const surface = new Float32Array(size * 3);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  const skyQuiet = new Float32Array(size);

  const { photoColumn, gapLeft, gapRight } = placeBlocks(columns);
  const ledgeRow = ledgeRowFor(columns);
  const rise = ledgeRow - ledge;
  const kerb = KERB - rise;

  // Real mid-distance Akihabara skyline bridging cleanly across the gap right above the app window
  const midHeight = Math.max(54, Math.min(MID_ROWS, Math.round((gapRight - gapLeft) * 0.5)));
  const midTop = Math.max(words.bottom + 4, ledge - Math.round(midHeight * 0.76));
  const midBottom = Math.min(kerb, midTop + midHeight);
  const actualMidH = Math.max(1, midBottom - midTop);
  const gapSpan = Math.max(1, gapRight - gapLeft);

  const midDark = assets.midDark;
  const midLight = assets.midLight;

  for (let x = 0; x < columns; x++) {
    const from = photoColumn(x);
    for (let y = 0; y < rows; y++) {
      const at = y * columns + x;
      const row = y + rise;
      const aside = Math.max(0, Math.abs(x - columns / 2) - words.half);
      const above = Math.max(0, words.top - y, y - words.bottom);
      skyQuiet[at] = smooth(Math.hypot(aside / 34, above / 18));

      if (row >= KERB) {
        ground[at] = ROAD;
        continue;
      }

      if (from >= 0 && row >= 0 && row < PHOTO_ROWS) {
        const source = row * PHOTO_COLUMNS + from;
        if (assets.core.city[source] === 1) {
          ground[at] = CITY;
          light[at] = assets.core.light[source] ?? 0;
          for (let c = 0; c < 3; c++) {
            surface[at * 3 + c] = assets.core.surface[source * 3 + c] ?? 0;
            shine[at * 3 + c] = assets.core.shine[source * 3 + c] ?? 0;
          }
          continue;
        }
      }

      // Real mid-distance Akihabara skyline across the center gap, continuing down to kerb for wet reflections
      if (gapRight > gapLeft && x >= gapLeft - 14 && x < gapRight + 14 && y >= midTop && y < kerb) {
        const u = (x - (gapLeft - 14)) / (gapSpan + 28);
        const mx = Math.min(MID_COLUMNS - 1, Math.max(0, Math.floor(u * MID_COLUMNS)));
        const my =
          y < midBottom
            ? Math.min(
                MID_ROWS - 1,
                Math.max(0, Math.floor(((y - midTop) / actualMidH) * MID_ROWS)),
              )
            : Math.min(MID_ROWS - 1, MID_ROWS - 1 - ((y - midBottom) % 16));
        const mAt = my * MID_COLUMNS + mx;
        if (theme === "dark" && midDark && midDark.city[mAt] === 1) {
          ground[at] = FAR_CITY;
          light[at] = midDark.light[mAt] ?? 0;
          for (let c = 0; c < 3; c++) {
            surface[at * 3 + c] = midDark.surface[mAt * 3 + c] ?? 0;
            shine[at * 3 + c] = midDark.shine[mAt * 3 + c] ?? 0;
          }
        } else if (theme === "light" && midLight && midLight.city[mAt] === 1) {
          ground[at] = FAR_CITY;
          for (let c = 0; c < 3; c++) {
            surface[at * 3 + c] = midLight.surface[mAt * 3 + c] ?? 0;
          }
        }
      }
    }
  }

  // Place the yellow Chuo-Sobu train cleanly on the green viaduct right above the app window ledge
  const viaduct: Viaduct = {
    left: gapLeft,
    right: gapRight,
    row: Math.min(ledge - 5, midTop + Math.round(actualMidH * 0.66)),
  };

  return { ...fit, ground, surface, light, shine, skyQuiet, kerb, viaduct };
}
