import { hex } from "../crossing/sprite";

/** Greys for the machines. Colour belongs to screens, buttons, the seat and the signs. */
export type Palette = {
  readonly dark: boolean;
  readonly ink: string;
  /** A cabinet's white shell from its brightest face to its shaded one. */
  readonly shell: readonly [bright: string, plain: string, shade: string, deep: string];
  readonly seam: string;
  readonly glass: string;
  readonly chrome: string;
};

const LIGHT: Palette = {
  dark: false,
  ink: "#141414",
  shell: ["#ffffff", "#f3f3f3", "#dcdcdc", "#b9b9b9"],
  seam: "#a8a8a8",
  glass: "#161616",
  chrome: "#8d8d8d",
};

const DARK: Palette = {
  dark: true,
  ink: "#050505",
  shell: ["#9a9a9a", "#6c6c6c", "#454545", "#2c2c2c"],
  seam: "#1f1f1f",
  glass: "#060606",
  chrome: "#8a8a8a",
};

export const paletteFor = (dark: boolean): Palette => (dark ? DARK : LIGHT);

export function mix(from: string, to: string, share: number): string {
  const [a, b] = [hex(from), hex(to)];
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * share);
  return `#${[at(0), at(1), at(2)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
