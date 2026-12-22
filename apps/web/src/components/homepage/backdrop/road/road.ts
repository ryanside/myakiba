import { LIGHT_TONES, tone } from "./tone";
import type { Sampler } from "./light";

type Coat = {
  /** How bright it is with no light on it. */
  readonly base: number;
  /** How much of the light that falls on it comes back. */
  readonly gives: number;
};

/** What the road is made of, by night and by day. Paint gives back most of the light, asphalt little. */
const COATS = {
  asphalt: { night: { base: 9, gives: 0.34 }, day: { base: 80, gives: 0.34 } },
  stripe: { night: { base: 27, gives: 0.82 }, day: { base: 248, gives: 0.12 } },
  kerb: { night: { base: 20, gives: 0.56 }, day: { base: 176, gives: 0.12 } },
} as const satisfies Record<string, { readonly night: Coat; readonly day: Coat }>;

const KERB_ROWS = 3;
/** The rows of the crossing, and the bare road between it and the page below. */
const CROSSING = 42;
const VERGE = 6;
/** The road's lines run to a point this far above the kerb. */
const HORIZON = 27;
/** A stripe and its gap, side by side, where they are nearest. */
const PAIR = 32;

export type Road = {
  readonly columns: number;
  /** The road's rows, from the kerb to the section's end. */
  readonly rows: number;
  /** The column that all lines run to. */
  readonly middle: number;
  readonly dark: boolean;
  readonly lightAt: Sampler;
};

function coatAt(x: number, y: number, { columns, rows, middle }: Road): keyof typeof COATS {
  if (y < KERB_ROWS) return "kerb";
  const left = rows - y;
  const deep = Math.min(CROSSING + rows / 14, rows - KERB_ROWS * 3);
  if (left > deep || left <= VERGE || columns === 0) return "asphalt";
  const pairs = ((x - middle) / (y + HORIZON)) * ((rows + HORIZON) / PAIR);
  return pairs - Math.floor(pairs) < 0.5 ? "stripe" : "asphalt";
}

export type PaintRoad = (target: Uint32Array, phase: number) => void;

/** A road under the light of the town above it. `target` holds only the road's own rows. */
export function createRoad(road: Road): PaintRoad {
  const { columns, rows, dark, lightAt } = road;
  const coats = Array.from(
    { length: columns * rows },
    (_, at) => COATS[coatAt(at % columns, Math.floor(at / columns), road)],
  );
  const light = new Float32Array(3);
  return (target, phase) => {
    for (const [at, coat] of coats.entries()) {
      const x = at % columns;
      const y = Math.floor(at / columns);
      lightAt(x, y, light);
      const [r = 0, g = 0, b = 0] = light;
      if (!dark) {
        const { base, gives } = coat.day;
        const dry = base * (1 - gives);
        target[at] = tone(dry + r * gives, dry + g * gives, dry + b * gives, 1, LIGHT_TONES);
        continue;
      }
      const { base, gives } = coat.night;
      const ripple = Math.sin(y * 0.42 - phase * 1.2 + Math.sin(x * 0.07 + phase * 0.5) * 2);
      const gain = gives * (1 + 0.018 * ripple);
      target[at] = tone(base + r * gain, base + g * gain, base + b * gain, 1, LIGHT_TONES);
    }
  };
}
