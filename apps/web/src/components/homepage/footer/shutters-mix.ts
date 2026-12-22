import { pack } from "@/components/homepage/dither";
import { stepsDown } from "@/components/homepage/mix";
import type { Rgb, Surface } from "./stage";

/** How far down the pavement a shop's light comes, in pavements, under a closed shutter and an open one. */
const REACH = { closed: 0.9, open: 1.9 } as const;
/** How far the outline of a reflection moves in and out, in dots, at the far end of the pavement. */
const SWAY = 1.6;
/** The outer shape of a reflection beside its core. */
const EDGE = { inset: 5, tone: 0.58 } as const;

export type Doorway = { readonly from: number; readonly to: number; readonly ink: Rgb };

/** The pavement in front of the shops, wet, so each doorway's light lies on it as one flat shape. */
export function wetPavement(surface: Surface, ground: number, doorways: readonly Doorway[]) {
  const { width, height, pixels } = surface;
  const depth = height - ground;
  const pools = doorways.map(({ from, to, ink: [r, g, b] }) => ({
    from: from + 1,
    to: to - 1,
    steps: stepsDown(Math.ceil(depth * REACH.open)).map((step) => ({
      ...step,
      edge: pack(r, g, b, Math.round(step.tone * EDGE.tone * 255)),
      core: pack(r, g, b, Math.round(step.tone * 255)),
    })),
  }));

  return (seconds: number, openOf: (shop: number) => number) => {
    pixels.fill(0, ground * width);
    for (const [i, { from, to, steps }] of pools.entries()) {
      const pull = (REACH.closed + (REACH.open - REACH.closed) * openOf(i)) / REACH.open;
      for (const [at, { row, thick, edge, core }] of steps.entries()) {
        const top = ground + Math.round(row * pull);
        const end = Math.min(height, ground + Math.round((row + thick) * pull));
        const sway = SWAY * (at / steps.length) * Math.sin(seconds * 0.8 + at * 1.7 + i);
        const out = Math.round(sway - at * 0.8);
        const [left, right] = [Math.max(0, from - out), Math.min(width, to + out)];
        const inset = Math.min(EDGE.inset, Math.floor((right - left) / 4));
        for (let y = top; y < end; y++) {
          pixels.fill(edge, y * width + left, y * width + right);
          pixels.fill(core, y * width + left + inset, y * width + right - inset);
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
