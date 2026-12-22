import { pack } from "@/components/homepage/dither";
import { dice, ripples } from "@/components/homepage/mix";
import type { Rgb, Surface } from "./stage";

/** A shop's light on the wet pavement gets weaker in these steps, from the shutter to the viewer. */
const STEPS = [1, 0.74, 0.5, 0.3, 0.16] as const;
/** How far down the pavement that light comes, in pavements, under a closed shutter and an open one. */
const REACH = { closed: 0.86, open: 2.1 } as const;
/** A piece of a parted line shorter than this would be a speck, so it is left out. */
const SHORTEST = 3;
/** How far a line's ends wander, in dots, at the shutter and at the viewer. */
const WANDER = { near: 0.35, far: 1.9 } as const;

/** One level line of a reflection, with its two ends wandering by themselves. */
type Line = {
  readonly row: number;
  readonly thick: number;
  /** How far each end stands out past the shop, in dots. */
  readonly out: readonly [left: number, right: number];
  readonly sway: number;
  readonly pace: readonly [left: number, right: number];
  readonly phase: readonly [left: number, right: number];
  /** Where the line parts, as a share of its length, and how wide, in dots. */
  readonly part: { readonly at: number; readonly wide: number } | null;
};

export type Doorway = { readonly from: number; readonly to: number; readonly ink: Rgb };

function linesOf(depth: number, seed: number, across: number): readonly Line[] {
  const roll = dice(seed * 6121 + 5);
  const rows = ripples(depth, seed);
  const lines: Line[] = [];
  for (const [row, ripple] of rows.entries()) {
    if (ripple.tone === 0 || rows[row - 1] === ripple) continue;
    const down = row / depth;
    const stray = (0.3 + down) * Math.min(9, 3 + across / 14);
    const parted = down > 0.3 && roll() < 0.35 + down * 0.5;
    lines.push({
      row,
      thick: rows[row + 1] === ripple ? 2 : 1,
      out: [(roll() * 1.5 - 1) * stray - ripple.slip, (roll() * 1.5 - 1) * stray + ripple.slip],
      sway: WANDER.near + (WANDER.far - WANDER.near) * down,
      pace: [0.6 + roll() * 0.5, 0.6 + roll() * 0.5],
      phase: [roll() * 6.3, roll() * 6.3],
      part: parted ? { at: 0.2 + roll() * 0.6, wide: 2 + Math.round(roll() * stray) } : null,
    });
  }
  return lines;
}

/** The pavement in front of the shops, wet, so each doorway's light lies on it in level lines. */
export function wetPavement(surface: Surface, ground: number, doorways: readonly Doorway[]) {
  const { width, height, pixels } = surface;
  const depth = height - ground;
  const sheets = doorways.map(({ from, to, ink: [r, g, b] }, i) => ({
    from: from + 1,
    to: to - 1,
    lines: linesOf(depth, i + 1, to - from),
    inks: STEPS.map((step) => pack(r, g, b, Math.round(step * 255))),
  }));

  return (seconds: number, openOf: (shop: number) => number) => {
    pixels.fill(0, ground * width);
    for (const [i, { from, to, lines, inks }] of sheets.entries()) {
      const reach = depth * (REACH.closed + (REACH.open - REACH.closed) * openOf(i));
      for (const { row, thick, out, sway, pace, phase, part } of lines) {
        const ink = inks[Math.floor((row / reach) * STEPS.length)];
        if (ink === undefined) break;
        const wander = (end: 0 | 1) => sway * Math.sin(seconds * pace[end] + phase[end]);
        const left = Math.max(0, Math.round(from - out[0] - wander(0)));
        const right = Math.min(width, Math.round(to + out[1] + wander(1)));
        const cut = part ? Math.round(from + (to - from) * part.at + wander(0)) : width;
        const on = cut + (part?.wide ?? 0);
        const pieces = [
          [left, Math.min(cut, right)],
          [Math.max(on, left), right],
        ] as const;
        for (let y = ground + row; y < Math.min(height, ground + row + thick); y++) {
          for (const [start, end] of pieces) {
            if (end - start >= SHORTEST) pixels.fill(ink, y * width + start, y * width + end);
          }
        }
      }
    }
  };
}

/** The shadow a lifted shutter throws into its shop, in two flat bands under its lip. */
export function shutterShade([r, g, b]: Rgb) {
  const tone = (step: number) =>
    pack(Math.round(r * step), Math.round(g * step), Math.round(b * step), 255);
  const bands = [tone(0.58), tone(0.78)];
  const lit = tone(1);
  return (under: number, deep: number) => bands[Math.floor((under / deep) * 2)] ?? lit;
}
