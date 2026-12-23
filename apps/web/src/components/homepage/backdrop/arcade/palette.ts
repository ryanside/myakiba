import { hex } from "../crossing/sprite";

/** The hall is dark by day too. Its machines are grey, and colour belongs to screens, buttons, seats
    and signs. */
export const PALETTE = {
  ink: "#050505",
  wall: "#1f1d19",
  panel: "#161615",
  /** The tubes of a ceiling lamp, the box they sit in and the light they leave on the panels. */
  lamp: "#c9c2ab",
  lampBox: "#24231f",
  lampEdge: "#3a3833",
  lampLight: "#d8cba0",
  rod: "#2c2c2c",
  /** A cabinet's shell from its brightest face to its shaded one. */
  shell: ["#9a9a9a", "#6c6c6c", "#454545", "#2c2c2c"],
  joint: "#1f1f1f",
  glass: "#060606",
  chrome: "#8a8a8a",
  chromeShade: "#474747",
} as const;

/** How much of a screen's light the shell and a player's outline take. */
export const SPILL = 0.5;
export const RIM = 0.8;

export function mix(from: string, to: string, share: number): string {
  const [a, b] = [hex(from), hex(to)];
  const at = (i: 0 | 1 | 2) => Math.round(a[i] + (b[i] - a[i]) * share);
  return `#${[at(0), at(1), at(2)].map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;
}
