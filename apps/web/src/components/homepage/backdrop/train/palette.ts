import type { Ramp } from "./light";

/** Greys for the ink and the steel. Colour belongs to the stripe, the sign and what people carry. */
export type Palette = {
  readonly dark: boolean;
  readonly page: string;
  readonly ink: string;
  /** The outline of the canopy and its columns, quieter than the ink. */
  readonly frame: string;
  readonly thin: string;
  /** The town beyond the track, and its windows. */
  readonly far: string;
  readonly farLine: string;
  readonly lamp: string;
  /** The light under the canopy, on the town, and on the platform's floor. */
  readonly air: Ramp;
  readonly town: Ramp;
  readonly floor: Ramp;
  /** What the lit train throws on the floor. By day it is not seen. */
  readonly spill?: Ramp;
  readonly pantograph: string;
  readonly steel: string;
  readonly steelLine: string;
  readonly body: string;
  readonly bodyLight: string;
  readonly bodyShade: string;
  readonly roof: string;
  readonly roofShade: string;
  readonly edge: string;
  readonly under: string;
  readonly underLight: string;
  readonly nose: string;
  readonly glass: string;
  readonly windshield: string;
  readonly person: string;
  readonly personFar: string;
  readonly yellow: string;
  readonly yellowShade: string;
  readonly people: {
    readonly hair: string;
    readonly skin: string;
    readonly coat: string;
    readonly coatShade: string;
    readonly legs: string;
    readonly legsShade: string;
    readonly shoes: string;
  };
};

const LIGHT: Palette = {
  dark: false,
  page: "#ffffff",
  ink: "#141414",
  frame: "#2e2e2e",
  thin: "#7d7d7d",
  far: "#f4f4f4",
  farLine: "#eaeaea",
  lamp: "#ffffff",
  air: [
    [0, 0, 0, 0.19],
    [0, 0, 0, 0.08],
    [0, 0, 0, 0],
  ],
  town: [
    [0, 0, 0, 0.14],
    [0, 0, 0, 0.07],
    [0, 0, 0, 0],
  ],
  floor: [
    [0, 0, 0, 0.26],
    [0, 0, 0, 0.12],
    [0, 0, 0, 0],
  ],
  pantograph: "#1c1c1c",
  steel: "#f1f1f1",
  steelLine: "#a6a6a6",
  body: "#d9d9d9",
  bodyLight: "#f3f3f3",
  bodyShade: "#a9a9a9",
  roof: "#c2c2c2",
  roofShade: "#8f8f8f",
  edge: "#1c1c1c",
  under: "#2b2b2b",
  underLight: "#5e5e5e",
  nose: "#ffffff",
  glass: "#ffffff",
  windshield: "#161616",
  person: "#1a1a1a",
  personFar: "#b9b9b9",
  yellow: "#ffd400",
  yellowShade: "#e3b400",
  people: {
    hair: "#141414",
    skin: "#e6e6e6",
    coat: "#3a3a3a",
    coatShade: "#262626",
    legs: "#1f1f1f",
    legsShade: "#4a4a4a",
    shoes: "#141414",
  },
};

const DARK: Palette = {
  dark: true,
  page: "#0a0a0a",
  ink: "#e9e9e9",
  frame: "#8e8e8e",
  thin: "#7a7a7a",
  far: "#151515",
  farLine: "#202020",
  lamp: "#fff8e2",
  air: [
    [255, 170, 0, 0],
    [255, 170, 0, 0.32],
    [255, 226, 130, 0.8],
  ],
  town: [
    [255, 170, 0, 0],
    [255, 170, 0, 0.3],
    [255, 214, 90, 0.75],
  ],
  floor: [
    [255, 170, 0, 0],
    [255, 176, 0, 0.45],
    [255, 228, 140, 0.9],
  ],
  spill: [
    [255, 190, 40, 0],
    [255, 208, 90, 0.4],
    [255, 240, 190, 0.85],
  ],
  pantograph: "#c4c4c4",
  steel: "#1b1b1b",
  steelLine: "#5b5b5b",
  body: "#a3a3a3",
  bodyLight: "#d2d2d2",
  bodyShade: "#707070",
  roof: "#7b7b7b",
  roofShade: "#525252",
  edge: "#0a0a0a",
  under: "#3a3a3a",
  underLight: "#6f6f6f",
  nose: "#f1f1f1",
  glass: "#fff8e2",
  windshield: "#101010",
  person: "#171717",
  personFar: "#b6ad97",
  yellow: "#ffd400",
  yellowShade: "#dcae00",
  people: {
    hair: "#333333",
    skin: "#dedede",
    coat: "#5c5c5c",
    coatShade: "#424242",
    legs: "#7c7c7c",
    legsShade: "#9a9a9a",
    shoes: "#e4e4e4",
  },
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);

/** What people bring home from Akihabara, in the colours it is sold in. */
export const GOODS = [
  "#ff4f93",
  "#00b8b0",
  "#e8302a",
  "#1f7be0",
  "#ff8a1c",
  "#2fae55",
  "#ff9cc4",
  "#35c3f2",
] as const;
