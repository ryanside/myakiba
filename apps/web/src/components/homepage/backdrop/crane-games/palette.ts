/** The machines are white and grey. Colour belongs to the prizes, the buttons and the prize doors. */
export type Palette = {
  readonly ink: string;
  readonly panel: string;
  readonly panelLight: string;
  readonly panelShade: string;
  readonly seam: string;
  readonly post: string;
  readonly postShade: string;
  readonly sign: string;
  readonly signInk: string;
  /** The back of a lit case, from the lamp down. */
  readonly wall: readonly [string, string, string, string];
  readonly side: string;
  readonly lamp: string;
  /** The prize door, which one can see through a little. */
  readonly flap: string;
  readonly flapShade: string;
  readonly flapInk: string;
  /** A printed card by day, lamps at night. */
  readonly price: string;
  readonly priceInk: string;
  readonly steel: string;
  readonly steelShade: string;
  /** The outline of what stands in the light of a case. */
  readonly shell: string;
  readonly glare: string;
  readonly tile: string;
  readonly grout: string;
  /** How much of what stands above it the polished floor gives back. */
  readonly shine: number;
};

const LIGHT: Palette = {
  ink: "#141414",
  panel: "#fafafa",
  panelLight: "#ffffff",
  panelShade: "#dcdcdc",
  seam: "#b4b4b4",
  post: "#ffffff",
  postShade: "#cfcfcf",
  sign: "#ffffff",
  signInk: "#141414",
  wall: ["#fafafa", "#f3f3f3", "#ebebeb", "#e2e2e2"],
  side: "#d9d9d9",
  lamp: "#ffffff",
  flap: "#e9e9e9",
  flapShade: "#c4c4c4",
  flapInk: "#5e5e5e",
  price: "#ffffff",
  priceInk: "#141414",
  steel: "#d2d2d2",
  steelShade: "#8b8b8b",
  shell: "#141414",
  glare: "rgb(255 255 255 / 0.4)",
  tile: "#ffffff",
  grout: "#e6e6e6",
  shine: 0.32,
};

const DARK: Palette = {
  ink: "#0a0a0a",
  panel: "#303030",
  panelLight: "#5c5c5c",
  panelShade: "#222222",
  seam: "#161616",
  post: "#d6d6d6",
  postShade: "#7c7c7c",
  sign: "#f6f6f6",
  signInk: "#141414",
  wall: ["#ffffff", "#efefef", "#dadada", "#c2c2c2"],
  side: "#a6a6a6",
  lamp: "#ffffff",
  flap: "#191919",
  flapShade: "#101010",
  flapInk: "#8a8a8a",
  price: "#0f0f0f",
  priceInk: "#ffb41f",
  steel: "#d2d2d2",
  steelShade: "#7b7b7b",
  shell: "#2a2a2a",
  glare: "rgb(255 255 255 / 0.28)",
  tile: "#0f0f0f",
  grout: "#1b1b1b",
  shine: 0.85,
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);

/** One fabric or plastic: lit, plain, in shade, and the line around it. */
export type Dye = readonly [light: string, plain: string, shade: string, line: string];

export const DYES = {
  pink: ["#ffd3e4", "#ff9cc4", "#ea6fa4", "#8f2f5e"],
  rose: ["#ff9cbd", "#ff4f93", "#d42c70", "#74123b"],
  orange: ["#ffc98a", "#f79a3a", "#d6741a", "#743a08"],
  yellow: ["#fff09a", "#ffd92e", "#e8ae00", "#7d5600"],
  green: ["#c2ec8e", "#7ccc3f", "#4f9e25", "#235010"],
  mint: ["#b8f3e2", "#54d6b8", "#28a88d", "#0d5648"],
  blue: ["#a8dcff", "#4fb0f0", "#2a80cc", "#12406f"],
  navy: ["#5f83d6", "#2f55b4", "#203c86", "#0f1e4a"],
  lilac: ["#e6d6ff", "#bd9ff2", "#9372d2", "#47307c"],
  brown: ["#d9a470", "#b67a45", "#8b5428", "#45260e"],
  cream: ["#fffdf6", "#fbeccd", "#e4cb9f", "#7c6440"],
  white: ["#ffffff", "#f7f7f7", "#d2d2d2", "#5c5c5c"],
  red: ["#ff8a7d", "#e8302a", "#b01c1c", "#5a0a0c"],
  black: ["#5a5a5a", "#333333", "#1f1f1f", "#0c0c0c"],
} as const satisfies Readonly<Record<string, Dye>>;

export type DyeName = keyof typeof DYES;
