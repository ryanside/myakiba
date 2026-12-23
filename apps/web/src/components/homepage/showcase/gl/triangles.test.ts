import { describe, expect, test } from "bun:test";
import { roundedRect, starOutline } from "../geometry";
import { Outline } from "./outline";
import type { Flat } from "./outline";
import { triangles } from "./triangles";

/** Twice the ground a ring or a triangle covers, above zero when it runs against the clock. */
const covered = (ring: readonly Flat[]) =>
  ring.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = ring[(i + 1) % ring.length] ?? [0, 0];
    return sum + x * nextY - nextX * y;
  }, 0);

function cut(outline: Outline) {
  const rings = [outline, ...outline.holes].map((ring) => ring.points());
  const points = rings.flat();
  const corners = triangles(
    points,
    rings.map((ring) => ring.length),
  );
  const pieces: number[] = [];
  for (let i = 0; i < corners.length; i += 3)
    pieces.push(
      covered(corners.slice(i, i + 3).map((corner) => points[corner] ?? [Infinity, Infinity])),
    );
  const [whole = 0, ...holes] = rings.map((ring) => Math.abs(covered(ring)));
  return { pieces, ground: holes.reduce((left, hole) => left - hole, whole) };
}

/** The shelf's front: a board with a row of openings, some as wide as two. */
function front() {
  const board = new Outline();
  roundedRect(board, -2, -1.2, 4, 2.4, 0.16);
  for (const [x, y, width] of [
    [-1.9, 0.1, 1],
    [-0.8, 0.1, 2.6],
    [-1.9, -1.1, 2.1],
    [0.3, -1.1, 1.5],
  ] as const) {
    const hole = new Outline();
    roundedRect(hole, x, y, width, 1, 0.07);
    board.holes.push(hole);
  }
  return board;
}

describe("triangles", () => {
  for (const [name, outline] of [
    ["a star, which has corners that point inwards", starOutline(5, 1, 0.45)],
    ["a board with openings", front()],
  ] as const) {
    test(`covers ${name}, once and all facing the same way`, () => {
      const { pieces, ground } = cut(outline);
      expect(pieces.every((piece) => piece > 0) || pieces.every((piece) => piece < 0)).toBe(true);
      expect(Math.abs(pieces.reduce((sum, piece) => sum + piece, 0))).toBeCloseTo(ground, 6);
    });
  }
});
