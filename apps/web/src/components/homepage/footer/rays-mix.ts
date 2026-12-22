import { pack } from "@/components/homepage/dither";
import type { Compose } from "./picture";
import { hangLight } from "./rays-light";
import { packRgb } from "./stage";
import type { Spot } from "./stage";
import { LETTER_COLORS, readWordmark } from "./wordmark";
import type { Wordmark } from "./wordmark";

/** The light gets weaker in these flat steps, each one an arc around the lamp. */
const STEPS = [1, 0.8, 0.6, 0.42, 0.26, 0.13] as const;
/** How much less the arcs count the way across than the way down, so they lie flat. */
const FLAT = 0.42;

type Run = { readonly y: number; readonly from: number; readonly to: number };

/** The two ends of every row of each letter. A letter is one piece, so its shadow is too. */
function outlines({ mask, cuts }: Wordmark, width: number): readonly (readonly Run[])[] {
  const rows = mask.length / width;
  return LETTER_COLORS.map((_, i) => {
    const start = Math.max(0, Math.round(cuts[i] ?? 0));
    const end = Math.min(width, Math.round(cuts[i + 1] ?? 0));
    const runs: Run[] = [];
    for (let y = 0; y < rows; y++) {
      const row = mask.subarray(y * width + start, y * width + end);
      const from = row.indexOf(1);
      if (from !== -1) runs.push({ y, from: start + from, to: start + row.lastIndexOf(1) + 1 });
    }
    return runs;
  });
}

/** The rays as clean flat colour that falls off in arcs around the lamp. */
export const composeMix: Compose = (surface, canvas) => {
  const { width, height, pixels, dark } = surface;
  const word = readWordmark(surface, canvas);
  if (!word) return () => false;
  const { mask, cuts } = word;
  const inks = LETTER_COLORS.map(packRgb);
  const letters = Uint8Array.from({ length: width }, (_, x) =>
    Math.max(
      0,
      Math.min(
        inks.length - 1,
        cuts.findLastIndex((cut) => cut <= x),
      ),
    ),
  );
  const top = Math.max(0, Math.floor(word.top));
  const foot = Math.min(height, Math.ceil(word.bottom));
  const body = packRgb(dark ? [255, 255, 255] : [0, 0, 0]);
  const hang = hangLight(width, height, word.bottom - word.top);
  const letterRuns = outlines(word, width);

  const weaker = LETTER_COLORS.map(([r, g, b]) =>
    STEPS.map((step) => pack(r, g, b, Math.round(step * 255))),
  );

  /** How far up the ray from a dot to the light meets a letter, or -1. */
  const meet = (x: number, y: number, light: Spot): number => {
    const lean = (light.x - x) / (y - light.y);
    for (let up = 0; up <= y - top; up++) {
      const at = Math.round(x + lean * up);
      if (at < 0 || at >= width) return -1;
      if (mask[(y - up) * width + at] === 1) return up;
    }
    return -1;
  };

  return (moment) => {
    const light = hang(moment);
    pixels.fill(0);
    for (let y = top; y < foot; y++) {
      const lean = y - light.y;
      for (let x = 0; x < width; x++) {
        const up = meet(x, y, light);
        if (up < 0) continue;
        const from = Math.round(x + ((light.x - x) * up) / lean);
        pixels[y * width + x] = up === 0 ? body : (inks[letters[from] ?? 0] ?? 0);
      }
    }
    /** Each letter's ray as how far its two sides lean from upright. */
    const rays = letterRuns.map((runs) => {
      let from = Infinity;
      let to = -Infinity;
      for (const run of runs) {
        from = Math.min(
          from,
          (run.from - light.x) / (run.y + (run.from < light.x ? 0 : 1) - light.y),
        );
        to = Math.max(to, (run.to - light.x) / (run.y + (run.to > light.x ? 0 : 1) - light.y));
      }
      return { from, to };
    });
    const under = letters[Math.max(0, Math.min(width - 1, Math.floor(light.x)))] ?? 0;
    const near = foot + (height - foot) * 0.12 - light.y;
    const far = height - light.y;
    for (let y = foot; y < height; y++) {
      const down = y + 0.5 - light.y;
      const stepAt = (x: number) =>
        Math.floor(((Math.hypot((x - light.x) * FLAT, down) - near) / (far - near)) * STEPS.length);
      // A ray further out was met later, so it lies over the one inside it.
      const lay = (i: number) => {
        const ray = rays[i];
        if (!ray) return;
        const a = Math.max(0, Math.round(light.x + ray.from * down));
        const b = Math.min(width, Math.round(light.x + ray.to * down));
        for (let x = a; x < b; x++) {
          pixels[y * width + x] = weaker[i]?.[Math.max(0, stepAt(x))] ?? 0;
        }
      };
      for (let i = under; i >= 0; i--) lay(i);
      for (let i = under + 1; i < inks.length; i++) lay(i);
    }
    return true;
  };
};
