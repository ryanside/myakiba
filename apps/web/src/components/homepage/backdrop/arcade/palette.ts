import { hex } from "../crossing/sprite";

/** Greys for the machines. Colour belongs to screens, buttons, seats and signs. */
export type Palette = {
  readonly dark: boolean;
  readonly ink: string;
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
};

const LIGHT: Palette = {
  dark: false,
  ink: "#141414",
  shell: ["#ffffff", "#f3f3f3", "#dcdcdc", "#b9b9b9"],
  seam: "#a8a8a8",
  glass: "#161616",
  chrome: "#8d8d8d",
  chromeShade: "#5c5c5c",
  spill: 0,
  rim: 0,
  floor: 0.6,
};

const DARK: Palette = {
  dark: true,
  ink: "#050505",
  shell: ["#9a9a9a", "#6c6c6c", "#454545", "#2c2c2c"],
  seam: "#1f1f1f",
  glass: "#060606",
  chrome: "#8a8a8a",
  chromeShade: "#474747",
  spill: 0.5,
  rim: 0.8,
  floor: 0.92,
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);

export function mix(from: string, to: string, share: number): string {
  const [a, b] = [hex(from), hex(to)];
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * share);
  return `#${[at(0), at(1), at(2)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
