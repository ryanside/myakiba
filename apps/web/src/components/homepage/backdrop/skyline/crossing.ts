/** How wide a bar is at the front of the picture, in dots. The gaps are as wide. */
const BAR = 10;
/** Rows from the kerb up to where the bars would meet. Far enough that a bar stays one clean piece. */
const VANISH = 96;
const LONGEST = 30;

/** A road with fewer rows than this has no room for a crossing. */
const SHORTEST = 14;

/** Which dots of a road are the painted bars of the crossing at the reader's feet. */
export function crossingOn(columns: number, depth: number): Uint8Array {
  const painted = new Uint8Array(columns * depth);
  if (depth < SHORTEST) return painted;
  const first = depth - Math.min(LONGEST, depth - 7);
  for (let y = first + 1; y < depth - 5; y++) {
    const bar = ((y + VANISH) / (depth + VANISH)) * BAR;
    for (let x = 0; x < columns; x++) {
      const across = Math.round((x - columns / 2) / bar);
      painted[y * columns + x] = Math.abs(across) % 2;
    }
  }
  return painted;
}
