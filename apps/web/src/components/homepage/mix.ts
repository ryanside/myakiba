/** The same row of numbers from 0 to 1 for the same seed. */
export function dice(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

/** One flat step of a reflection. The steps touch, so together they are one solid shape. */
export type Step = {
  readonly row: number;
  readonly thick: number;
  /** How much of the light this step gives back. */
  readonly tone: number;
  /** How wide the step is beside the first one. */
  readonly wide: number;
};

const TONES = [1, 0.76, 0.54, 0.35, 0.2, 0.1] as const;

/**
 * Flat bands on wet roads and polished floors: a reflection falls off in a few touching steps that
 * get taller and narrower toward the viewer. Row 0 is where the reflection starts.
 */
export function stepsDown(depth: number): readonly Step[] {
  const ends = TONES.map((_, i) => Math.round(depth * ((i + 1) / TONES.length) ** 1.5));
  return TONES.map((tone, i) => {
    const row = ends[i - 1] ?? 0;
    return { row, thick: (ends[i] ?? depth) - row, tone, wide: 1 - i * 0.07 };
  });
}
