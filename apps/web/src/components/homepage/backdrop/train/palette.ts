import type { Ramp } from "./light";

export type Palette = {
  /** The platform's edge, and the slab under it. */
  readonly ink: string;
  readonly slab: string;
  /** The short shadow under what stands on the platform. By night there is none. */
  readonly shadow?: string;
  /** What the lit train lays on the platform. By day there is none. */
  readonly spill?: Ramp;
  readonly body: string;
  readonly bodyLight: string;
  readonly bodyShade: string;
  readonly roof: string;
  readonly roofShade: string;
  readonly edge: string;
  readonly nose: string;
  readonly glass: string;
  readonly rail: string;
  readonly windshield: string;
  readonly yellow: string;
  readonly yellowShade: string;
  readonly board: string;
  readonly leg: string;
  readonly hair: string;
  readonly coat: string;
  readonly coatShade: string;
  readonly trousers: string;
  readonly shoes: string;
};

const LIGHT: Palette = {
  ink: "#141414",
  slab: "#e4e4e4",
  shadow: "#d4d4d4",
  body: "#d9d9d9",
  bodyLight: "#f3f3f3",
  bodyShade: "#a9a9a9",
  roof: "#c2c2c2",
  roofShade: "#8f8f8f",
  edge: "#1c1c1c",
  nose: "#ffffff",
  glass: "#ffffff",
  rail: "#b9b9b9",
  windshield: "#161616",
  yellow: "#ffd400",
  yellowShade: "#e3b400",
  board: "#ffffff",
  leg: "#4a4a4a",
  hair: "#141414",
  coat: "#3a3a3a",
  coatShade: "#262626",
  trousers: "#1f1f1f",
  shoes: "#141414",
};

const DARK: Palette = {
  ink: "#8e8e8e",
  slab: "#1b1b1b",
  spill: [
    [255, 190, 40, 0],
    [255, 208, 90, 0.16],
    [255, 226, 140, 0.4],
  ],
  body: "#a3a3a3",
  bodyLight: "#d2d2d2",
  bodyShade: "#707070",
  roof: "#7b7b7b",
  roofShade: "#525252",
  edge: "#0a0a0a",
  nose: "#f1f1f1",
  glass: "#fff8e2",
  rail: "#b6ad97",
  windshield: "#2e2e2e",
  yellow: "#ffd400",
  yellowShade: "#dcae00",
  board: "#fbfaf4",
  leg: "#8e8e8e",
  hair: "#333333",
  coat: "#5c5c5c",
  coatShade: "#424242",
  trousers: "#7c7c7c",
  shoes: "#e4e4e4",
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);
