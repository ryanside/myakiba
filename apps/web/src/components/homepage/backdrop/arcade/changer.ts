import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

/* 両替, small change, cut from DotGothic16. */
const CHANGE = [
  ".....................#.....#....",
  "###############......#.....#....",
  ".......#..........######.######.",
  ".......#.............#.....#....",
  ".......#.........###############",
  ".#############.......#.....##...",
  ".#.....#.....#.....##.#...#..#..",
  ".#..#..#..#..#...##....#.#....##",
  ".#..#..#..#..#.....###########..",
  ".#..#..#..#..#.....#.........#..",
  ".#..#..#..#..#.....###########..",
  ".#..#######..#.....#.........#..",
  ".#...........#.....#.........#..",
  ".#...........#.....###########..",
  ".#........####.....#.........#..",
] as const;

/** The machine that turns a note into hundred-yen coins. */
export const CHANGER = { width: 42, height: 94 } as const;

export function drawChanger(pen: Pen, palette: Palette, x: number, y: number) {
  const [bright, plain, shade, deep] = palette.shell;
  const { width, height } = CHANGER;
  pen.save();
  pen.translate(x, y);
  box(pen, palette.ink, 0, 1, width, height - 1);
  box(pen, palette.ink, 1, 0, width - 2, height);
  box(pen, plain, 1, 1, width - 2, height - 4);
  box(pen, "#ffd21f", 1, 1, width - 2, 21);
  box(pen, "#fff0a3", 1, 1, width - 2, 1);
  stamp(pen, CHANGE, { "#": "#141414" }, 5, 4);
  box(pen, palette.ink, 1, 22, width - 2, 1);
  box(pen, bright, 1, 23, 1, height - 27);
  box(pen, shade, width - 4, 23, 3, height - 27);
  box(pen, palette.ink, 6, 28, 28, 15);
  box(pen, palette.shell[3], 7, 29, 26, 13);
  box(pen, "#2fd16b", 9, 31, 12, 2);
  box(pen, palette.ink, 9, 36, 14, 3);
  box(pen, "#e8d9b0", 11, 37, 10, 4);
  box(pen, "#b08d4a", 14, 38, 3, 2);
  box(pen, "#e8203a", 27, 31, 4, 4);
  box(pen, palette.seam, 6, 47, 28, 1);
  box(pen, palette.ink, 9, 54, 22, 13);
  box(pen, deep, 10, 55, 20, 11);
  box(pen, palette.glass, 11, 57, 18, 7);
  for (const [coin, lift] of [
    [13, 0],
    [17, 1],
    [22, 0],
  ] as const) {
    box(pen, "#e4e4e4", coin, 61 - lift, 4, 3);
    box(pen, "#8f8f8f", coin, 63 - lift, 4, 1);
  }
  box(pen, palette.seam, 5, 72, 30, 17);
  box(pen, plain, 6, 73, 28, 15);
  box(pen, palette.chrome, 29, 79, 2, 3);
  box(pen, palette.chromeShade, 2, height - 3, width - 4, 2);
  pen.restore();
}
