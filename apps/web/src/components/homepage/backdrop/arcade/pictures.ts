import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { SCREEN } from "./cabinet";
import { write } from "./font";

const { width, height } = SCREEN;

/* ハイスコア, high score, in letters five dots high. */
const HIGH_SCORE = [
  ".#.#.....#..####..####..#####",
  ".#.#....#......#.....#......#",
  ".#.#..##......#......#....##.",
  "#...#..#.....#.#.....#....#..",
  "#...#..#....#...#.####...#...",
] as const;

const SCORES = [
  ["AKI", "9870", "#ffe14d"],
  ["YUI", "8640", "#ffffff"],
  ["KEN", "7310", "#ffffff"],
] as const;

/** The list of the best players. */
export function drawScores(pen: Pen) {
  box(pen, "#101010", 0, 0, width, height);
  stamp(pen, HIGH_SCORE, { "#": "#ff4d5e" }, 1, 1);
  for (const [i, [name, score, color]] of SCORES.entries()) {
    write(pen, color, name, 2, 8 + i * 6);
    write(pen, color, score, 16, 8 + i * 6);
  }
}

const ALIEN = [
  "....###....",
  "..#######..",
  ".#########.",
  ".##..#..##.",
  ".#########.",
  "..#.#.#.#..",
  ".#..#.#..#.",
] as const;
const SHIP = ["...#...", ".#####.", "#######"] as const;
const STARS = [
  [4, 4],
  [27, 7],
  [2, 15],
  [24, 17],
  [9, 20],
] as const;

/** A visitor from space over a small ship. */
export function drawSpace(pen: Pen) {
  box(pen, "#101010", 0, 0, width, height);
  for (const [x, y] of STARS) box(pen, "#8a8a8a", x, y, 1, 1);
  stamp(pen, ALIEN, { "#": "#35d07f" }, 10, 6);
  stamp(pen, SHIP, { "#": "#ffffff" }, 12, height - 5);
}
