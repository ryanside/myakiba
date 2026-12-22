/** An ordered dither's thresholds, eight by eight. */
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28,
  52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7,
  39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

export const bayer = (x: number, y: number) => ((BAYER[(y % 8) * 8 + (x % 8)] ?? 0) + 0.5) / 64;

/** One pixel as `ImageData` lays it out. */
export const pack = (r: number, g: number, b: number, a: number) =>
  a * 2 ** 24 + b * 2 ** 16 + g * 2 ** 8 + r;

export const CATCH_MS = 620;

/** A tube light's stutter: [share of the time gone, brightness from there on]. */
export const STUTTER = [
  [0, 0.55],
  [0.12, 0.08],
  [0.26, 0.8],
  [0.36, 0.2],
  [0.52, 1],
] as const;

/** How bright a tube light is this long after it is switched on. */
export function catchLevel(elapsed: number): number {
  if (elapsed < 0) return 0;
  const gone = elapsed / CATCH_MS;
  return STUTTER.findLast(([from]) => gone >= from)?.[1] ?? 1;
}
