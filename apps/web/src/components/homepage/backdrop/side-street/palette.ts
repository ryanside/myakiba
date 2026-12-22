import { mix } from "../arcade/palette";

const INK = "#141414";
const NIGHT_INK = "#050505";
/** What a wall sinks into when only the shops light it. */
const NIGHT = "#0b0b0d";

export type Palette = {
  readonly dark: boolean;
  readonly ink: string;
  /** The colour a painted thing shows in the sun, or beside the lit windows at night. */
  readonly tone: (color: string, share?: number) => string;
};

export const paletteFor = (dark: boolean): Palette =>
  dark
    ? {
        dark,
        ink: NIGHT_INK,
        tone: (color, share = 0.62) => mix(color, NIGHT, share),
      }
    : { dark, ink: INK, tone: (color) => color };
