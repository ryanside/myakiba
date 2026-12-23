import { NARROWEST, WIDEST, oddsOf } from "../src/components/homepage/showcase/items/bits";
import type { Bits } from "../src/components/homepage/showcase/items/bits";
import { PLACES, UNIT, body, flatten } from "../src/components/homepage/showcase/items/unpack";
import type { Body, Guide } from "../src/components/homepage/showcase/items/unpack";

/* Writes items/cast.bin, the homepage shelf's sculpted items. The page's own reader gives back every item of
   that file, so change one and pack them all again: figure, plush and mecha, in 4095, 2047 and 4095 steps. */

/** Writes each yes or no by narrowing the same range the page's reader narrows. */
class Writer implements Bits {
  readonly bytes: number[] = [];
  private readonly odds = oddsOf();
  private low = 0;
  private range = WIDEST;

  bit(slot: number, wanted: boolean): boolean {
    const yes = this.odds.share(slot, this.range);
    if (wanted) this.range = yes;
    else {
      this.range -= yes;
      this.low += yes;
    }
    this.odds.learn(slot, wanted);
    this.widen();
    return wanted;
  }

  digits(count: number, wanted: number): number {
    this.range = Math.floor(this.range / 2 ** count);
    this.low += this.range * wanted;
    this.widen();
    return wanted;
  }

  private widen(): void {
    for (; this.range < NARROWEST; this.range *= 256) this.byte();
  }

  private byte(): void {
    if (this.low >= 2 ** 32) {
      this.low -= 2 ** 32;
      let last = this.bytes.length - 1;
      while (this.bytes[last] === 255) {
        this.bytes[last] = 0;
        last -= 1;
      }
      this.bytes[last] = at(this.bytes, last) + 1;
    }
    this.bytes.push(Math.floor(this.low / 2 ** 24));
    this.low = (this.low % 2 ** 24) * 256;
  }

  end(): Uint8Array {
    for (let i = 0; i < 4; i++) this.byte();
    return Uint8Array.from(this.bytes);
  }
}

export type Sculpt = Body & {
  /** The number of steps its longest side is told in. */
  readonly steps: number;
  /** Flat faces only: their slants follow from the corners. */
  readonly plain: boolean;
};

const at = (row: ArrayLike<number>, i: number) => row[i] ?? 0;

function guideOf(sculpt: Sculpt): Guide {
  const { positions, normals, uvs, indices, groups, steps, plain } = sculpt;
  const count = positions.length / 3;
  const low = [0, 1, 2].map((k) => {
    let least = Infinity;
    for (let i = k; i < positions.length; i += 3) least = Math.min(least, at(positions, i));
    return Math.floor(least * UNIT);
  });
  let size = 0;
  for (const [i, spot] of positions.entries())
    size = Math.max(size, Math.ceil(spot * UNIT) - at(low, i % 3));
  const spots = Array.from(positions, (spot, i) =>
    Math.round(((spot * UNIT - at(low, i % 3)) / size) * steps),
  );
  const places = Array.from(uvs, (place, i) => Math.round(place * at(PLACES, i % 2)));
  const values = [
    count,
    plain ? 1 : 0,
    size,
    steps,
    ...low,
    groups.length,
    ...groups.flatMap(({ name, count: length }) => [
      name.length,
      ...Array.from(name, (letter) => letter.codePointAt(0) ?? 0),
      length / 3,
    ]),
  ];

  /** Which triangles have each edge, and which of them the walk has been to. */
  const sides = new Map<number, number[]>();
  const been = new Uint8Array(indices.length / 3);
  for (const [i, corner] of indices.entries()) {
    const next = at(indices, i % 3 === 2 ? i - 2 : i + 1);
    const key = corner * count + next;
    sides.set(key, [...(sides.get(key) ?? []), Math.floor(i / 3)]);
  }
  /** The walk's numbers for the corners it has met, and back. */
  const numbers = new Int32Array(count).fill(-1);
  const met: number[] = [];
  let meant = 0;
  let opening: readonly number[] = [];
  const cornersOf = (triangle: number) => [0, 1, 2].map((k) => at(indices, triangle * 3 + k));
  let first = 0;
  let group = 0;

  const seed = () => {
    let range = groups[group];
    while (range && been.subarray(range.start / 3, (range.start + range.count) / 3).every(Boolean))
      range = groups[(group += 1)];
    if (!range) throw new Error("The walk asks for more triangles than there are");
    const last = met.at(-1) ?? 0;
    let best = { far: Infinity, triangle: 0, side: 0 };
    for (let triangle = range.start / 3; triangle < (range.start + range.count) / 3; triangle++) {
      if (been[triangle] === 1) continue;
      for (const [side, corner] of cornersOf(triangle).entries()) {
        let far = at(numbers, corner) < 0 ? 0.5 : 0;
        for (let k = 0; k < 3; k++)
          far += (at(spots, corner * 3 + k) - at(spots, last * 3 + k)) ** 2;
        if (far < best.far) best = { far, triangle, side };
      }
    }
    been[best.triangle] = 1;
    const corners = cornersOf(best.triangle);
    opening = [0, 1, 2].map((k) => at(corners, (best.side + k) % 3));
  };
  /** The walk's number for a corner. A new one gets the next number, which the walk is about to give it. */
  const numberOf = (corner: number) => {
    const number = at(numbers, corner);
    if (number >= 0) return number;
    numbers[corner] = met.length;
    met.push(corner);
    meant = corner;
    return -1;
  };
  return {
    value: () => at(values, first++),
    seed,
    corner: (side) => numberOf(at(opening, side)),
    beyond: (from, to) => {
      const [a, b] = [at(met, from), at(met, to)];
      const triangle = (sides.get(b * count + a) ?? []).find((one) => been[one] !== 1);
      if (triangle === undefined) return -2;
      been[triangle] = 1;
      return numberOf(cornersOf(triangle).find((corner) => corner !== a && corner !== b) ?? 0);
    },
    spot: (row) => (row < 3 ? at(spots, meant * 3 + row) : at(places, meant * 2 + row - 3)),
    slant: (corner, side) => {
      const from = at(met, corner) * 3;
      return at(flatten(at(normals, from), at(normals, from + 1), at(normals, from + 2)), side);
    },
  };
}

/** The end of work that pauses. */
export function finished<Result>(work: Generator<undefined, Result>): Result {
  let step = work.next();
  while (step.done !== true) step = work.next();
  return step.value;
}

export function packed(sculpts: readonly Sculpt[]): Uint8Array {
  const writer = new Writer();
  for (const sculpt of sculpts) finished(body(writer, guideOf(sculpt)));
  return writer.end();
}
