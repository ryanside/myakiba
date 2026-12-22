import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Screen } from "./games/game";
import { mix } from "./palette";
import type { Palette } from "./palette";
import { block } from "./shapes";

/** A sit-down cabinet from the front, about 66 pixels to the metre. */
export const CABINET = { width: 54, height: 96 } as const;

/** The middle of the monitor, from the cabinet's top left corner. */
const MONITOR = { x: 27, y: 37 } as const;

export const screenAt = ({ width, height }: Screen) => ({
  x: MONITOR.x - width / 2,
  y: MONITOR.y - height / 2,
});

export type Trim = {
  /** The light its screen gives off, as one colour. */
  readonly light: string;
  readonly sign: string;
  readonly emblem: Emblem;
};

const GREEN = "#19c37d";
const PINK = "#ff5c9e";
const YELLOW = "#ffd21f";

/** How far the sign's top rows are cut back, so that its corners are round. */
const SHOULDER = [6, 4, 2, 1];

function drawSign(pen: Pen, palette: Palette, { sign, emblem }: Trim) {
  const [bright, plain, shade] = palette.shell;
  const left = (row: number) => 6 - Math.floor(row / 7) + (SHOULDER[row] ?? 0);
  for (let i = 0; i < 18; i++) {
    const x = left(i);
    box(pen, palette.ink, x, i, CABINET.width - x * 2, 1);
    if (i === 0) continue;
    const inner = Math.max(x + 1, left(i - 1));
    box(pen, i < 3 ? bright : plain, inner, i, CABINET.width - inner * 2, 1);
  }
  box(pen, shade, CABINET.width - 7, 5, 2, 13);
  block(pen, palette.ink, 9, 3, 36, 13, 2);
  box(pen, sign, 11, 4, 32, 4);
  box(pen, mix(sign, "#ffffff", 0.55), 11, 5, 32, 1);
  box(pen, palette.glass, 10, 8, 34, 7);
  drawEmblem(pen, sign, emblem);
}

/** Made-up marks where a cabinet carries its game's name. */
const EMBLEMS = {
  wings: ["#...........#", "###...#...###", ".#####O#####.", "...###O###...", ".....###....."],
  gems: [".#..O..#..O..", "###OOO###OOO.", "#########OOO.", "###OOO###OOO.", ".#..O..#..O.."],
  bolt: ["......OOO....", "..####OO####.", "....OOOOO....", ".#####OO###..", ".....OO......"],
  crown: ["..#...#...#..", "..##.###.##..", "..#########..", "..#########..", "..OOOOOOOOO.."],
  wall: ["###.OOO.###..", ".............", "..OOO.###.OOO", ".............", "......##....."],
  wheel: ["...####......", "..######.OOO.", ".########OOOO", ".OO####OO....", ".OO....OO...."],
} as const satisfies Record<string, readonly string[]>;

type Emblem = keyof typeof EMBLEMS;

function drawEmblem(pen: Pen, color: string, emblem: Emblem) {
  stamp(pen, EMBLEMS[emblem], { "#": color, O: "#ffffff" }, 21, 9);
  for (const x of [12, 37]) box(pen, mix(color, "#000000", 0.35), x, 11, 5, 1);
}

function drawPanel(pen: Pen, palette: Palette, lit: string) {
  const [bright, plain, shade, deep] = palette.shell;
  for (let i = 0; i < 3; i++) {
    box(pen, palette.ink, 2 - i, 58 + i, CABINET.width - 4 + i * 2, 1);
    box(pen, plain, 3 - i, 58 + i, CABINET.width - 6 + i * 2, 1);
  }
  block(pen, palette.ink, 0, 60, CABINET.width, 14, 2);
  block(pen, lit, 1, 60, CABINET.width - 2, 13, 2);
  box(pen, palette.glass, 4, 61, CABINET.width - 8, 7);
  box(pen, mix(bright, lit, 0.4), 2, 69, CABINET.width - 4, 1);
  box(pen, shade, 1, 71, CABINET.width - 2, 1);
  box(pen, deep, 2, 72, CABINET.width - 4, 1);
  for (const [x, color] of [
    [8, GREEN],
    [32, PINK],
  ] as const) {
    box(pen, palette.chrome, x + 1, 63, 1, 3);
    box(pen, color, x, 60, 3, 3);
    box(pen, "#ffffff", x, 60, 1, 1);
    for (let i = 0; i < 3; i++) {
      box(pen, color, x + 6 + i * 3, 63 - (i === 1 ? 1 : 0), 2, 2);
      box(pen, mix(color, "#000000", 0.25), x + 6 + i * 3, 66 - (i === 1 ? 1 : 0), 2, 1);
    }
  }
  for (const x of [25, 28]) box(pen, YELLOW, x, 64, 2, 2);
}

function drawBase(pen: Pen, palette: Palette) {
  const [, plain, shade, deep] = palette.shell;
  box(pen, palette.ink, 3, 74, 48, 22);
  box(pen, plain, 4, 74, 46, 18);
  box(pen, deep, 4, 74, 46, 2);
  box(pen, shade, 47, 76, 3, 16);
  box(pen, palette.seam, 7, 78, 21, 12);
  box(pen, plain, 8, 79, 19, 10);
  box(pen, palette.seam, 30, 78, 16, 12);
  box(pen, shade, 31, 79, 14, 10);
  box(pen, palette.ink, 33, 80, 4, 2);
  box(pen, "#e8203a", 40, 80, 3, 2);
  box(pen, palette.chrome, 37, 85, 2, 2);
  box(pen, palette.chromeShade, 5, 93, 44, 2);
}

export function drawCabinet(pen: Pen, palette: Palette, x: number, y: number, trim: Trim) {
  const [bright, plain, shade] = palette.shell;
  const lit = mix(bright, trim.light, palette.spill);
  pen.save();
  pen.translate(x, y);
  drawBase(pen, palette);
  box(pen, palette.ink, 2, 17, 50, 43);
  box(pen, plain, 3, 18, 48, 41);
  box(pen, bright, 3, 18, 1, 41);
  box(pen, shade, 49, 18, 2, 41);
  block(pen, palette.ink, 5, 18, 44, 40, 2);
  block(pen, palette.glass, 6, 19, 42, 38, 2);
  drawSign(pen, palette, trim);
  drawPanel(pen, palette, lit);
  pen.restore();
}
