import { onVariant, variantNow } from "./variants";

let known: boolean | undefined;
let heard = false;

/**
 * Temporary: whether the page is drawn in the mix of materials instead of one dither everywhere.
 * Drawing code asks for every dot, so the answer is kept until the choice changes.
 */
export function mixed(): boolean {
  if (!heard) {
    heard = true;
    onVariant(() => {
      known = undefined;
    });
  }
  return (known ??= variantNow("effect") === "mix");
}

/** The same row of numbers from 0 to 1 for the same seed. */
export function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/** Flat bands, for light in the air: the limit everywhere, so a glow falls off in hard rings. */
export const BAND = 0.5;

/** One row of a reflection. */
export type Ripple = {
  /** How much of the light this row gives back, in four steps. Nothing between two lines. */
  readonly tone: number;
  /** How far the row slips sideways, in dots. */
  readonly slip: number;
  /** How wide the row is beside what it reflects. */
  readonly wide: number;
};

/** One unbroken line of a reflection: the rows from `row` that move together. */
export type Line = Ripple & { readonly row: number; readonly thick: number };

const GAP: Ripple = { tone: 0, slip: 0, wide: 1 };

/** The tone of a line this share of the way down. */
function toneAt(down: number): number {
  if (down < 0.3) return 1;
  if (down < 0.55) return 0.62;
  return down < 0.8 ? 0.36 : 0.2;
}

/**
 * Line tone, for wet roads and polished floors: a reflection breaks into level lines that thin out,
 * part and slip further as they come nearer. Row 0 is where the reflection starts.
 */
export function lines(depth: number, seed = 8): readonly Line[] {
  const roll = dice(seed * 7919 + 13);
  const all: Line[] = [];
  for (let row = 0; row < depth;) {
    const down = row / depth;
    const thick = Math.min(depth - row, down < 0.45 ? 2 : 1);
    all.push({
      row,
      thick,
      tone: toneAt(down),
      slip: Math.round((roll() * 4 - 2) * (0.4 + down * 1.6)),
      wide: 1 + (roll() - 0.5) * (0.2 + down * 0.5),
    });
    row += thick + 1 + Number(down >= 0.35) + Number(down >= 0.7);
  }
  return all;
}

/** The same lines row by row. */
export function ripples(depth: number, seed?: number): readonly Ripple[] {
  const rows: Ripple[] = Array.from({ length: depth }, () => GAP);
  for (const line of lines(depth, seed)) rows.fill(line, line.row, line.row + line.thick);
  return rows;
}
