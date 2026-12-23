import type { Ramp } from "../train/light";

/** A figure shop under white tubes, the same by day and by night. */
export const PALETTE = {
  line: "#1f1c1a",
  /** The wall and the counter where the tubes do not reach, and the light the tubes lay on them. */
  wall: "#eeeae2",
  underBoard: "#d6cfc3",
  top: "#eae5dc",
  light: [
    [255, 253, 249, 0],
    [255, 253, 249, 0.6],
    [255, 253, 249, 1],
  ] satisfies Ramp,
  ceiling: "#f7f4ee",
  lamp: "#ffffff",
  board: "#ffffff",
  rail: "#f4f0e9",
  tag: "#ffffff",
  front: "#e6e0d6",
  frontShade: "#cfc8bc",
  glass: "#c3bcb0",
  kick: "#2b2725",
  metal: "#dcd9d4",
  metalLight: "#faf9f6",
  metalShade: "#a5a19b",
} as const;

/** The clerk's own colours, by the letters they are drawn with. */
export const CLERK_INKS = {
  d: "#1b1717",
  h: "#33292a",
  H: "#1f1819",
  i: "#6b5553",
  s: "#ffdcc4",
  S: "#f0b596",
  e: "#1b1717",
  w: "#ffffff",
  W: "#d9d5ce",
  m: "#b5544f",
  a: "#27466f",
  A: "#1b3353",
  y: "#ffd400",
  g: "#2fae55",
} as const;
