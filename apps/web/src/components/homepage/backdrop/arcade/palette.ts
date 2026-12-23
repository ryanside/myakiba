import { hex } from "../crossing/sprite";

/** Greys for the hall and its machines. Colour belongs to screens, buttons, seats and signs. */
export type Palette = {
  readonly dark: boolean;
  readonly page: string;
  readonly ink: string;
  /** The hall beyond the first row: its edges and its tiles. */
  readonly edge: string;
  readonly tile: string;
  readonly ceiling: string;
  /** The tubes of a ceiling lamp and the box they sit in. */
  readonly lamp: string;
  readonly lampBox: string;
  readonly lampEdge: string;
  /** A cabinet's white shell from its brightest face to its shaded one. */
  readonly shell: readonly [bright: string, plain: string, shade: string, deep: string];
  readonly seam: string;
  readonly glass: string;
  readonly chrome: string;
  readonly chromeShade: string;
  /** How much of a screen's light the shell, a player's outline and the floor take. */
  readonly spill: number;
  readonly rim: number;
  readonly floor: number;
  /** The light the ceiling lamps leave on the ceiling, the wall and the floor, and its cover. */
  readonly lampLight: string;
  readonly lampCover: number;
};

const LIGHT: Palette = {
  dark: false,
  page: "#ffffff",
  ink: "#141414",
  edge: "#d6d6d6",
  tile: "#ececec",
  ceiling: "#ffffff",
  lamp: "#ffffff",
  lampBox: "#e9e9e9",
  lampEdge: "#d6d6d6",
  shell: ["#ffffff", "#f3f3f3", "#dcdcdc", "#b9b9b9"],
  seam: "#a8a8a8",
  glass: "#161616",
  chrome: "#8d8d8d",
  chromeShade: "#5c5c5c",
  spill: 0,
  rim: 0,
  floor: 0.6,
  lampLight: "#ffe07a",
  lampCover: 0.44,
};

const DARK: Palette = {
  dark: true,
  page: "#0a0a0a",
  ink: "#050505",
  edge: "#262626",
  tile: "#191919",
  ceiling: "#0a0a0a",
  lamp: "#b9b4a2",
  lampBox: "#1c1c1b",
  lampEdge: "#2b2b2a",
  shell: ["#9a9a9a", "#6c6c6c", "#454545", "#2c2c2c"],
  seam: "#1f1f1f",
  glass: "#060606",
  chrome: "#8a8a8a",
  chromeShade: "#474747",
  spill: 0.5,
  rim: 0.8,
  floor: 0.92,
  lampLight: "#d8cba0",
  lampCover: 0.2,
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);

export function mix(from: string, to: string, share: number): string {
  const [a, b] = [hex(from), hex(to)];
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * share);
  return `#${[at(0), at(1), at(2)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
