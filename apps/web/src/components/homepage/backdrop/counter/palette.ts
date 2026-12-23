import type { Ramp } from "../train/light";

/** Greys for the counter and the till. Colour belongs to what is bought and to the total. */
export type Palette = {
  readonly top: string;
  readonly lip: string;
  readonly front: string;
  readonly shadow: string;
  /** The pool of light on the counter, by night only. */
  readonly light?: Ramp;
  readonly metal: string;
  readonly metalLight: string;
  readonly metalShade: string;
  readonly clerk: Readonly<Record<"d" | "h" | "i" | "s" | "S" | "w" | "a", string>>;
};

const LIGHT: Palette = {
  top: "#f3f3f3",
  lip: "#d2d2d2",
  front: "#e6e6e6",
  shadow: "rgb(0 0 0 / 0.2)",
  metal: "#d4d4d4",
  metalLight: "#f2f2f2",
  metalShade: "#a6a6a6",
  clerk: {
    d: "#1c1c1c",
    h: "#2b2b2b",
    i: "#4c4c4c",
    s: "#f7dcc8",
    S: "#e3bda4",
    w: "#ffffff",
    a: "#454545",
  },
};

const DARK: Palette = {
  top: "#171717",
  lip: "#2a2a2a",
  front: "#121212",
  shadow: "rgb(0 0 0 / 0.5)",
  light: [
    [255, 190, 80, 0],
    [255, 200, 110, 0.26],
  ],
  metal: "#6a6a6a",
  metalLight: "#8f8f8f",
  metalShade: "#444444",
  clerk: {
    d: "#050505",
    h: "#333333",
    i: "#555555",
    s: "#e6cbb7",
    S: "#c09c85",
    w: "#d9d6ce",
    a: "#4a4a4a",
  },
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);
