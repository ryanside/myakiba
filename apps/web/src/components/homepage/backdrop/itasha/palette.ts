/** The street is grey. Colour belongs to the cars, the drinks and the lights. */
export type Palette = {
  readonly night: boolean;
  readonly page: string;
  readonly ink: string;
  readonly steel: string;
  readonly steelShade: string;
  readonly line: string;
  readonly faint: string;
  readonly paint: string;
  readonly wire: string;
};

const DAY: Palette = {
  night: false,
  page: "#ffffff",
  ink: "#1a1a1a",
  steel: "#ffffff",
  steelShade: "#d6d6d6",
  line: "#c9c9c9",
  faint: "#ececec",
  paint: "#e6e6e6",
  wire: "#d2d2d2",
};

const NIGHT: Palette = {
  night: true,
  page: "#0a0a0a",
  ink: "#050505",
  steel: "#4a4a4a",
  steelShade: "#2e2e2e",
  line: "#303030",
  faint: "#181818",
  paint: "#2b2b2b",
  wire: "#2c2c2c",
};

export const paletteFor = (night: boolean): Palette => (night ? NIGHT : DAY);
