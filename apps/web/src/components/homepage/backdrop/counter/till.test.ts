import { describe, expect, test } from "bun:test";
import { ARM, armTo } from "./clerk";
import { QUIET, ROUND, momentAt } from "./round";
import { placesAt } from "./stage";

const STEP = 0.05;
const moments = Array.from({ length: Math.round((ROUND * 2) / STEP) }, (_, i) =>
  momentAt(i * STEP),
);

const lengthOf = (from: readonly [number, number], to: readonly [number, number]) =>
  Math.hypot(to[0] - from[0], to[1] - from[1]);

describe("the till", () => {
  test("never stretches the clerk's arm", () => {
    const longest = moments.map((moment) => {
      const [shoulder, elbow, hand] = armTo(placesAt(moment).hand);
      return Math.max(lengthOf(shoulder, elbow), lengthOf(elbow, hand));
    });
    expect(Math.max(...longest)).toBeLessThanOrEqual(ARM);
  });

  test("keeps still for a long spell before each thing moves and before the bag is swapped", () => {
    const spells = moments
      .map(({ share }) => (share === 0 ? "." : "m"))
      .join("")
      .split(/m+/)
      .map(({ length }) => length * STEP);
    expect(spells.length).toBe(5);
    expect(Math.min(...spells)).toBeGreaterThanOrEqual(QUIET - STEP);
  });
});
