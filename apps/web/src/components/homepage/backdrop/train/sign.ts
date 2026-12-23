import type { Palette } from "./palette";
import { box, stamp } from "./pixels";
import type { Pen } from "./pixels";

/* 秋葉原 */
const KANJI = [
  ".###...#.......#...#.....###########",
  "..#....#..#.###########..#....#.....",
  "#####..#..#....#...#.....#..#######.",
  "..#..#.#.#...#...#..#....#..#.....#.",
  ".##..#.#....###########..#..#######.",
  ".###.#.#.....#...#..#....#..#.....#.",
  "#.#.#..#.....#########...#..#######.",
  "#.#....##........#.......#.....#....",
  "..#...#.#...###########..#..#..#..#.",
  "..#..#...#.....#.#.#.....#.#...#...#",
  "..#.#.....#.###..#..###..#....##....",
] as const;

/* AKIHABARA */
const ROMAJI = [
  ".#..#.#.#.#.#..#..##...#..##...#.",
  "#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#",
  "###.##..#.###.###.##..###.##..###",
  "#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#.#",
  "#.#.#.#.#.#.#.#.#.##..#.#.#.#.#.#",
] as const;

const INK = "#161616";
const GREEN = "#00843d";
const HEIGHT = 32;
const BOARD = 24;
export const SIGN = 42;

/** The station's name on two legs. `x` is its left side and `feet` the row it stands on. */
export function drawSign(pen: Pen, palette: Palette, x: number, feet: number) {
  const y = feet - HEIGHT;
  if (palette.shadow) box(pen, palette.shadow, x + 4, feet - 1, SIGN - 6, 2);
  for (const leg of [x + 5, x + SIGN - 7]) box(pen, palette.leg, leg, y + BOARD, 2, HEIGHT - BOARD);
  box(pen, INK, x, y, SIGN, BOARD);
  box(pen, palette.board, x + 1, y + 1, SIGN - 2, BOARD - 2);
  stamp(pen, KANJI, { "#": INK }, x + 3, y + 2);
  box(pen, GREEN, x + 1, y + 14, SIGN - 2, 2);
  box(pen, palette.yellow, x + SIGN / 2 - 2, y + 14, 4, 2);
  stamp(pen, ROMAJI, { "#": INK }, x + 5, y + 17);
}
