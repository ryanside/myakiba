/** The sculpted items' file. Each item is told as a walk over its triangles: from every edge the walk says
    what lies beyond, and a new corner is told by how far it stands from where the last triangle, folded
    over that edge, would put it. scripts/pack-cast.ts writes the file with these same functions, so the two
    cannot drift apart. Every browser must reach the same numbers, so nothing here may use Math.hypot or
    another function whose last digits are left to the browser. */
import { POWERS, Reader } from "./bits";
import type { Bits } from "./bits";

/** One sculpted item, in plain numbers. */
export type Body = {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array;
  /** Each part's name and its run of indices. */
  readonly groups: readonly {
    readonly name: string;
    readonly start: number;
    readonly count: number;
  }[];
};

/** What the packer knows and the page does not. Corners go by the number the walk gave them. */
export type Guide = {
  /** The next of the values that open an item. */
  readonly value: () => number;
  /** Picks the triangle to go on from. */
  readonly seed: () => void;
  /** The seed's corner, or -1 when the walk has not met it. */
  readonly corner: (side: number) => number;
  /** The corner beyond an edge: -1 when it is new, -2 when nothing is there. */
  readonly beyond: (from: number, to: number) => number;
  /** A new corner's position and place on the sheet, in steps. */
  readonly spot: (row: number) => number;
  /** A corner's slant, in steps. */
  readonly slant: (corner: number, side: number) => number;
};

/** Every kind of number has its own slots: its length, its first two digits for each length, and its sign. */
const KIND = 128;
const LONGEST = 24;
const Kind = {
  value: 0,
  letter: 1,
  back: 2,
  spot: 9,
  place: 45,
  slant: 63,
  step: 73,
};
const NEW = Kind.step * KIND;
const STEP = NEW + 3;

const digitsIn = (value: number) => 32 - Math.clz32(Math.abs(value));

function tell(bits: Bits, kind: number, wanted: number): number {
  const slot = kind * KIND;
  const size = Math.abs(wanted);
  const long = digitsIn(size);
  let length = 0;
  while (bits.bit(slot + length, length < long)) length += 1;
  if (length === 0) return 0;
  let found = 1;
  let rest = length - 1;
  for (; rest > 0 && found < 4; rest--) {
    const digit = Math.floor(size / (POWERS[rest - 1] ?? 1)) % 2;
    found = found * 2 + (bits.bit(slot + LONGEST + length * 4 + found, digit === 1) ? 1 : 0);
  }
  while (rest > 0) {
    const count = Math.min(8, rest);
    rest -= count;
    const power = POWERS[count] ?? 1;
    found = found * power + bits.digits(count, Math.floor(size / (POWERS[rest] ?? 1)) % power);
  }
  return bits.bit(slot + KIND - 1, wanted < 0) ? -found : found;
}

/** What the walk finds beyond an edge. */
const Step = { fresh: 0, none: 1, right: 2, left: 3, both: 4, far: 5 };

/** How many steps a slant is told in, from the middle to the side. */
const SLANTS = 63;

/** A slant is a spot on an octahedron laid out flat, so two numbers tell it. */
export function flatten(x: number, y: number, z: number): readonly [number, number] {
  const size = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const u = x / size;
  const v = y / size;
  if (z >= 0) return [Math.round(u * SLANTS), Math.round(v * SLANTS)];
  return [
    Math.round((1 - Math.abs(v)) * (u < 0 ? -1 : 1) * SLANTS),
    Math.round((1 - Math.abs(u)) * (v < 0 ? -1 : 1) * SLANTS),
  ];
}

function lengthOf(x: number, y: number, z: number): number {
  const square = x * x + y * y + z * z;
  return Math.sqrt(square);
}

function unfold(u: number, v: number): readonly [number, number, number] {
  let x = u / SLANTS;
  let y = v / SLANTS;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)];
  const long = lengthOf(x, y, z);
  return [x / long, y / long, z / long];
}

/** The sheet's places are told in this many steps across and down. */
export const PLACES = [2048, 1024] as const;

/** One item's corners, in the order the walk meets them, and its triangles. */
class Walk {
  readonly spots: Int32Array;
  readonly places: Int32Array;
  readonly indices: Uint16Array;
  /** The corners each corner was told from. */
  readonly from: Int32Array;
  private readonly bits: Bits;
  private readonly guide: Guide | undefined;
  private corners = 0;
  private filled = 0;
  // An edge of the last triangles that may lead on: where it starts and ends, the corner behind it,
  // and its neighbours along the rim.
  private readonly tail: Int32Array;
  private readonly head: Int32Array;
  private readonly behind: Int32Array;
  private readonly before: Int32Array;
  private readonly after: Int32Array;
  private readonly open: Uint8Array;
  /** The latest edge that starts at each corner. */
  private readonly leaving: Int32Array;
  private readonly waiting: number[] = [];
  private edges = 0;

  constructor(corners: number, triangles: number, bits: Bits, guide?: Guide) {
    this.bits = bits;
    this.guide = guide;
    this.spots = new Int32Array(corners * 3);
    this.places = new Int32Array(corners * 2);
    this.from = new Int32Array(corners * 2).fill(-1);
    this.leaving = new Int32Array(corners).fill(-1);
    this.indices = new Uint16Array(triangles * 3);
    this.tail = new Int32Array(triangles * 3);
    this.head = new Int32Array(triangles * 3);
    this.behind = new Int32Array(triangles * 3);
    this.before = new Int32Array(triangles * 3);
    this.after = new Int32Array(triangles * 3);
    this.open = new Uint8Array(triangles * 3);
  }

  /** A new corner, told from the edge a-b and the corner c behind it, or from a alone. */
  private corner(a: number, b: number, c: number): number {
    const { spots, places, bits, guide } = this;
    const made = this.corners;
    this.corners += 1;
    this.from[made * 2] = a;
    this.from[made * 2 + 1] = b;
    let reach = a < 0 ? 11 : 10;
    if (b >= 0) {
      let widest = 0;
      for (let k = 0; k < 3; k++) {
        const here = spots[a * 3 + k] ?? 0;
        widest = Math.max(
          widest,
          Math.abs(here - (spots[b * 3 + k] ?? 0)),
          Math.abs(here - (spots[c * 3 + k] ?? 0)),
        );
      }
      reach = Math.min(9, digitsIn(widest));
    }
    for (let k = 0; k < 3; k++) {
      let guess = spots[a * 3 + k] ?? 0;
      if (b >= 0) guess += (spots[b * 3 + k] ?? 0) - (spots[c * 3 + k] ?? 0);
      const wanted = (guide?.spot(k) ?? 0) - guess;
      spots[made * 3 + k] = guess + tell(bits, Kind.spot + k * 12 + reach, wanted);
    }
    for (let k = 0; k < 2; k++) {
      let guess = places[a * 2 + k] ?? 0;
      let spread = 8;
      if (b >= 0) {
        const there = places[b * 2 + k] ?? 0;
        const back = places[c * 2 + k] ?? 0;
        spread = Math.min(7, digitsIn(Math.abs(guess - there) + Math.abs(guess - back)));
        guess += there - back;
      }
      const wanted = (guide?.spot(3 + k) ?? 0) - guess;
      places[made * 2 + k] = guess + tell(bits, Kind.place + k * 9 + spread, wanted);
    }
    return made;
  }

  private triangle(a: number, b: number, c: number): void {
    this.indices[this.filled] = a;
    this.indices[this.filled + 1] = b;
    this.indices[this.filled + 2] = c;
    this.filled += 3;
  }

  private edge(tail: number, head: number, behind: number): number {
    const edge = this.edges;
    this.edges += 1;
    this.tail[edge] = tail;
    this.head[edge] = head;
    this.behind[edge] = behind;
    this.open[edge] = 1;
    this.leaving[tail] = edge;
    this.waiting.push(edge);
    return edge;
  }

  private join(first: number, second: number): void {
    if (first >= 0) this.after[first] = second;
    if (second >= 0) this.before[second] = first;
  }

  private seed(): void {
    const { bits, guide } = this;
    guide?.seed();
    const met: number[] = [];
    for (let side = 0; side < 3; side++) {
      const known = guide?.corner(side) ?? 0;
      if (bits.bit(NEW + side, known < 0))
        met.push(this.corner(met[side - 1] ?? this.corners - 1, -1, -1));
      else met.push(this.corners - tell(bits, Kind.back, this.corners - known));
    }
    const [a = 0, b = 0, c = 0] = met;
    this.triangle(a, b, c);
    const rim = [this.edge(a, b, c), this.edge(b, c, a), this.edge(c, a, b)] as const;
    this.join(rim[0], rim[1]);
    this.join(rim[1], rim[2]);
    this.join(rim[2], rim[0]);
  }

  private stepTo(beyond: number, last: number, next: number): number {
    if (beyond === -2) return Step.none;
    if (beyond === -1) return Step.fresh;
    const left = last >= 0 && this.tail[last] === beyond;
    const right = next >= 0 && this.head[next] === beyond;
    if (left && right) return Step.both;
    if (left) return Step.left;
    return right ? Step.right : Step.far;
  }

  /** Walks over one part's triangles. */
  part(triangles: number): void {
    const { bits, guide, waiting, tail, head, before, after, open } = this;
    const end = this.filled + triangles * 3;
    let step: number = Step.far;
    while (this.filled < end) {
      this.seed();
      for (let edge = waiting.pop(); edge !== undefined; edge = waiting.pop()) {
        if (open[edge] === 0) continue;
        open[edge] = 0;
        const a = tail[edge] ?? 0;
        const b = head[edge] ?? 0;
        const last = before[edge] ?? 0;
        const next = after[edge] ?? 0;
        const beyond = guide?.beyond(a, b) ?? 0;
        const wanted = guide ? this.stepTo(beyond, last, next) : 0;
        const slot = STEP + (step * 4 + (last >= 0 ? 1 : 0) + (next >= 0 ? 2 : 0)) * 5;
        step = 0;
        while (step < 5 && bits.bit(slot + step, step < wanted)) step += 1;
        if (step === Step.none) {
          this.join(last, -1);
          this.join(-1, next);
          continue;
        }
        let c: number;
        if (step === Step.fresh) c = this.corner(a, b, this.behind[edge] ?? 0);
        else if (step === Step.left || step === Step.both) c = tail[last] ?? 0;
        else if (step === Step.right) c = head[next] ?? 0;
        else c = this.corners - tell(bits, Kind.back, this.corners - beyond);
        this.triangle(b, a, c);
        // The new triangle's two free edges take this one's place on the rim, unless they close on a neighbour.
        const rim = step === Step.far ? (this.leaving[c] ?? 0) : -1;
        let start = last;
        let finish = next;
        if (step === Step.left || step === Step.both) {
          open[last] = 0;
          start = before[last] ?? 0;
        } else {
          start = this.edge(a, c, b);
          this.join(last, start);
        }
        if (step === Step.right || step === Step.both) {
          open[next] = 0;
          finish = after[next] ?? 0;
        } else {
          finish = this.edge(c, b, a);
          this.join(finish, next);
        }
        if (step === Step.both && start === next) continue;
        if (rim >= 0 && open[rim] === 1) {
          const other = before[rim] ?? 0;
          this.join(start, rim);
          this.join(other, finish);
        } else if (step === Step.far) {
          this.join(start, -1);
          this.join(-1, finish);
        } else this.join(start, finish);
      }
    }
  }
}

/** Each triangle's own slant, one long, three numbers a triangle. */
function facing(spots: Int32Array, indices: Uint16Array): Float64Array {
  const slants = new Float64Array(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = (indices[i] ?? 0) * 3;
    const b = (indices[i + 1] ?? 0) * 3;
    const c = (indices[i + 2] ?? 0) * 3;
    const x = spots[a] ?? 0;
    const y = spots[a + 1] ?? 0;
    const z = spots[a + 2] ?? 0;
    const ux = (spots[b] ?? 0) - x;
    const uy = (spots[b + 1] ?? 0) - y;
    const uz = (spots[b + 2] ?? 0) - z;
    const vx = (spots[c] ?? 0) - x;
    const vy = (spots[c + 1] ?? 0) - y;
    const vz = (spots[c + 2] ?? 0) - z;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const long = lengthOf(nx, ny, nz) || 1;
    slants[i] = nx / long;
    slants[i + 1] = ny / long;
    slants[i + 2] = nz / long;
  }
  return slants;
}

/** Corners shared by several triangles: each slant is told from the middle one of its triangles'. */
function slantsOf(
  walk: Walk,
  flat: Float64Array,
  corners: number,
  bits: Bits,
  guide?: Guide,
): Float32Array {
  const { indices, from } = walk;
  const sums = new Float64Array(corners * 3);
  for (let i = 0; i < indices.length; i++) {
    const corner = (indices[i] ?? 0) * 3;
    const triangle = i - (i % 3);
    for (let k = 0; k < 3; k++)
      sums[corner + k] = (sums[corner + k] ?? 0) + (flat[triangle + k] ?? 0);
  }
  const slants = new Float32Array(corners * 3);
  /** How far each slant was off, which the next corner over is likely to be too. */
  const off = new Float64Array(corners * 3);
  const middle = new Float64Array(3);
  const lean = new Float64Array(3);
  for (let corner = 0; corner < corners; corner++) {
    const spot = corner * 3;
    const x = sums[spot] ?? 0;
    const y = sums[spot + 1] ?? 0;
    const z = sums[spot + 2] ?? 0;
    const long = lengthOf(x, y, z) || 1;
    const a = from[corner * 2] ?? 0;
    const b = from[corner * 2 + 1] ?? 0;
    let size = 0;
    for (let k = 0; k < 3; k++) {
      const one = a < 0 ? 0 : (off[a * 3 + k] ?? 0);
      const other = b < 0 ? one : (off[b * 3 + k] ?? 0);
      size += Math.abs(one) + Math.abs(other);
      middle[k] = (sums[spot + k] ?? 0) / long;
      lean[k] = (middle[k] ?? 0) + (one + other) * 0.35;
    }
    const kind = Kind.slant + Math.min(4, digitsIn(Math.floor(size * 10)));
    const guess = flatten(lean[0] ?? 0, lean[1] ?? 0, lean[2] ?? 0);
    const u = guess[0] + tell(bits, kind, (guide?.slant(corner, 0) ?? 0) - guess[0]);
    const v = guess[1] + tell(bits, kind + 5, (guide?.slant(corner, 1) ?? 0) - guess[1]);
    const slant = unfold(u, v);
    for (let k = 0; k < 3; k++) {
      slants[spot + k] = slant[k] ?? 0;
      off[spot + k] = (slant[k] ?? 0) - (middle[k] ?? 0);
    }
  }
  return slants;
}

/** Steps to the unit that sizes and low ends are told in. */
export const UNIT = 65_536;

/** Reads the next item, or writes the one the guide knows. It pauses once, halfway, for a page that has other
    things to do. */
export function* body(bits: Bits, guide?: Guide): Generator<undefined, Body> {
  const value = (kind: number = Kind.value) => tell(bits, kind, guide?.value() ?? 0);
  const corners = value();
  const plain = value() === 1;
  const step = value() / UNIT / value();
  const low = [value() / UNIT, value() / UNIT, value() / UNIT] as const;
  let start = 0;
  const groups = Array.from({ length: value() }, () => {
    const letters = Array.from({ length: value() }, () => value(Kind.letter));
    const count = value() * 3;
    start += count;
    return { name: String.fromCodePoint(...letters), start: start - count, count };
  });
  const walk = new Walk(corners, start / 3, bits, guide);
  for (const { count } of groups) walk.part(count / 3);
  yield;

  // Flat faces share no corner, and each takes its own triangle's slant.
  const { spots, places } = walk;
  const rows = plain ? start : corners;
  const indices = plain ? new Uint16Array(start) : walk.indices;
  const positions = new Float32Array(rows * 3);
  const uvs = new Float32Array(rows * 2);
  for (let row = 0; row < rows; row++) {
    const corner = plain ? (walk.indices[row] ?? 0) : row;
    if (plain) indices[row] = row;
    positions[row * 3] = (spots[corner * 3] ?? 0) * step + low[0];
    positions[row * 3 + 1] = (spots[corner * 3 + 1] ?? 0) * step + low[1];
    positions[row * 3 + 2] = (spots[corner * 3 + 2] ?? 0) * step + low[2];
    uvs[row * 2] = (places[corner * 2] ?? 0) / PLACES[0];
    uvs[row * 2 + 1] = (places[corner * 2 + 1] ?? 0) / PLACES[1];
  }
  const flat = facing(spots, walk.indices);
  if (!plain)
    return { positions, normals: slantsOf(walk, flat, corners, bits, guide), uvs, indices, groups };
  const normals = new Float32Array(rows * 3);
  for (let i = 0; i < normals.length; i++) normals[i] = flat[(i - (i % 9)) / 3 + (i % 3)] ?? 0;
  return { positions, normals, uvs, indices, groups };
}

/** Reads the items one at a time. */
export function bodiesOf(file: Uint8Array): () => Generator<undefined, Body> {
  const reader = new Reader(file);
  return () => body(reader);
}
