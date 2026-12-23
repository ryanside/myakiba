import type { Ramp } from "../train/light";

/** Greys for the shop. Colour belongs to what is for sale and to what lights up. */
export type Palette = {
  readonly dark: boolean;
  readonly page: string;
  readonly ink: string;
  readonly line: string;
  readonly thin: string;
  /** The board under the app window and the price rail on its edge. */
  readonly board: string;
  readonly boardShade: string;
  readonly rail: string;
  readonly tag: string;
  readonly lamp: string;
  /** The wall and the counter's top where no light falls on them, and the lamps' light. */
  readonly wall: string;
  /** What the stock behind the clerk sinks towards. */
  readonly stock: string;
  readonly top: string;
  readonly light: Ramp;
  /** The light in the glass case. */
  readonly caseLight: Ramp;
  /** The display's light, which is lost by day. */
  readonly glow?: Ramp;
  readonly lip: string;
  readonly front: string;
  readonly frontShade: string;
  readonly kick: string;
  readonly metal: string;
  readonly metalLight: string;
  readonly metalShade: string;
  readonly clerk: Readonly<Record<string, string>>;
};

const LIGHT: Palette = {
  dark: false,
  page: "#ffffff",
  ink: "#141414",
  line: "#2e2e2e",
  thin: "#b9b9b9",
  board: "#ffffff",
  boardShade: "#dcdcdc",
  rail: "#f1f1f1",
  tag: "#ffffff",
  lamp: "#ffffff",
  wall: "#c8c8c8",
  stock: "#e4e4e4",
  top: "#cdcdcd",
  light: [
    [255, 255, 255, 0],
    [255, 255, 255, 0.6],
    [255, 255, 255, 1],
  ],
  caseLight: [
    [255, 255, 255, 0],
    [255, 255, 255, 0.6],
    [255, 255, 255, 1],
  ],
  lip: "#ffffff",
  front: "#cacaca",
  frontShade: "#d2d2d2",
  kick: "#2b2b2b",
  metal: "#d9d9d9",
  metalLight: "#f6f6f6",
  metalShade: "#a3a3a3",
  clerk: {
    d: "#141414",
    h: "#262626",
    H: "#141414",
    i: "#5a5a5a",
    s: "#efefef",
    S: "#d2d2d2",
    e: "#141414",
    w: "#ffffff",
    W: "#d6d6d6",
    m: "#6a6a6a",
    a: "#3a3a3a",
    A: "#262626",
    y: "#ffd400",
    g: "#2fae55",
  },
};

const DARK: Palette = {
  dark: true,
  page: "#0a0a0a",
  ink: "#e9e9e9",
  line: "#050505",
  thin: "#4a4a4a",
  board: "#3b3b3b",
  boardShade: "#1f1f1f",
  rail: "#2a2a2a",
  tag: "#cfcfcf",
  lamp: "#fff8e2",
  wall: "#0f0f0f",
  stock: "#0f0f0f",
  top: "#141414",
  light: [
    [255, 184, 40, 0],
    [255, 184, 40, 0.3],
    [255, 232, 170, 0.85],
  ],
  caseLight: [
    [255, 184, 40, 0],
    [255, 184, 40, 0.28],
    [255, 232, 170, 0.75],
  ],
  glow: [
    [77, 255, 195, 0],
    [20, 200, 140, 0.5],
    [77, 255, 195, 0.75],
  ],
  lip: "#6c6b68",
  front: "#101010",
  frontShade: "#0e0e0e",
  kick: "#050505",
  metal: "#6f6f6f",
  metalLight: "#a9a9a9",
  metalShade: "#444444",
  clerk: {
    d: "#080808",
    h: "#343434",
    H: "#1c1c1c",
    i: "#7a7a7a",
    s: "#e9e4d8",
    S: "#b9b4a8",
    e: "#0c0c0c",
    w: "#f4f1e8",
    W: "#b4b1a8",
    m: "#6a5f5a",
    a: "#4a4a4a",
    A: "#333333",
    y: "#ffd400",
    g: "#2fae55",
  },
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);
