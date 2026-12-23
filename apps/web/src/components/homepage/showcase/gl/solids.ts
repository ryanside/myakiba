import type { Flat } from "./outline";
import { unit } from "./space";
import type { Vector } from "./space";

/** A solid as the graphics card takes it: triangles between corners. */
export type Solid = {
  /** Where each corner is, which way it faces and what part of a picture it shows. */
  readonly spots: Float32Array;
  readonly slants: Float32Array;
  readonly places: Float32Array;
  /** Three corners for each triangle. */
  readonly corners: Uint16Array | Uint32Array;
  /** Where each differently painted part starts among the corners, and how many it has. */
  readonly runs?: readonly (readonly [from: number, length: number])[];
};

/** A corner, and which way the surface faces there. */
type Point = readonly [spot: Vector, slant: Vector];

/** A row of corner numbers for a solid with `count` corners. */
export const cornersOf = (count: number, list: ArrayLike<number>) =>
  count > 65_535 ? new Uint32Array(list) : new Uint16Array(list);

/** Sheets of cloth with a corner wherever two threads cross, sewn into one solid. A flipped sheet is
    folded along the other diagonal of its squares and faces the other way. */
export function weave(
  sheets: readonly ((right: number, down: number) => Point)[],
  columns: number,
  rows: number,
  flipped = false,
): Solid {
  const spots: number[] = [];
  const slants: number[] = [];
  const places: number[] = [];
  const corners: number[] = [];
  for (const sheet of sheets) {
    const start = spots.length / 3;
    for (let down = 0; down <= rows; down++) {
      for (let right = 0; right <= columns; right++) {
        const [spot, slant] = sheet(right, down);
        spots.push(...spot);
        slants.push(...slant);
        places.push(right / columns, 1 - down / rows);
        if (right === columns || down === rows) continue;
        const a = start + down * (columns + 1) + right;
        const b = a + columns + 1;
        if (flipped) corners.push(a + 1, a, b + 1, a, b, b + 1);
        else corners.push(a, b, a + 1, b, b + 1, a + 1);
      }
    }
  }
  return {
    spots: new Float32Array(spots),
    slants: new Float32Array(slants),
    places: new Float32Array(places),
    corners: cornersOf(spots.length / 3, corners),
  };
}

/** The six sides of a box, each as threads that run right and down as you look at it. */
function sides(
  w: number,
  h: number,
  d: number,
  parts: number,
  round: (spot: Vector, slant: Vector) => Point,
): Solid {
  const thread = (i: number, size: number) => (i * size) / parts - size / 2;
  const side =
    (wide: number, tall: number, turn: (x: number, y: number) => Vector, slant: Vector) =>
    (right: number, down: number) =>
      round(turn(thread(right, wide), thread(down, tall)), slant);
  return weave(
    [
      side(d, h, (x, y) => [w / 2, -y, -x], [1, 0, 0]),
      side(d, h, (x, y) => [-w / 2, -y, x], [-1, 0, 0]),
      side(w, d, (x, y) => [x, h / 2, y], [0, 1, 0]),
      side(w, d, (x, y) => [x, -h / 2, -y], [0, -1, 0]),
      side(w, h, (x, y) => [x, -y, d / 2], [0, 0, 1]),
      side(w, h, (x, y) => [-x, -y, -d / 2], [0, 0, -1]),
    ],
    parts,
    parts,
  );
}

export function brick(w: number, h: number, d: number): Solid {
  return sides(w, h, d, 1, (spot, slant) => [spot, slant]);
}

/** A box with round edges, `fine` steps to half an edge. */
export function roundedBox(w: number, h: number, d: number, fine: number, radius: number): Solid {
  const parts = fine * 2 + 1;
  const r = Math.min(w / 2, h / 2, d / 2, radius);
  const half = 0.5 / parts;
  return sides(1, 1, 1, parts, ([x, y, z]) => {
    const slant = unit([x - Math.sign(x) * half, y - Math.sign(y) * half, z - Math.sign(z) * half]);
    const edge = (size: number, at: number, out: number) =>
      (size / 2 - r) * Math.sign(at) + out * r;
    return [[edge(w, x, slant[0]), edge(h, y, slant[1]), edge(d, z, slant[2])], slant];
  });
}

export function plane(w: number, h: number): Solid {
  return weave(
    [
      (right, down) => [
        [right * w - w / 2, h / 2 - down * h, 0],
        [0, 0, 1],
      ],
    ],
    1,
    1,
  );
}

export function ball(radius: number, columns: number, rows: number): Solid {
  return weave(
    [
      (right, down) => {
        const y = radius * Math.cos((down / rows) * Math.PI);
        const ring = Math.sqrt(radius * radius - y * y);
        const a = (right / columns) * Math.PI * 2;
        const spot: Vector = [-ring * Math.cos(a), y, ring * Math.sin(a)];
        return [spot, unit(spot)];
      },
    ],
    columns,
    rows,
    true,
  );
}

/** A ring lying in the picture's plane, or part of one. */
export function hoop(
  radius: number,
  tube: number,
  sidesRound: number,
  steps: number,
  arc = Math.PI * 2,
): Solid {
  return weave(
    [
      (side, step) => {
        const v = (side / sidesRound) * Math.PI * 2;
        const u = (step / steps) * arc;
        const slant: Vector = [Math.cos(v) * Math.cos(u), Math.cos(v) * Math.sin(u), Math.sin(v)];
        const out = radius + tube * Math.cos(v);
        return [[out * Math.cos(u), out * Math.sin(u), tube * Math.sin(v)], slant];
      },
    ],
    sidesRound,
    steps,
    true,
  );
}

/** A round slice standing on its rim's axis, flat above and below. */
export function disc(radius: number, height: number, columns: number): Solid {
  const spot = (column: number, r: number, y: number): Vector => {
    const a = (column / columns) * Math.PI * 2;
    return [r * Math.sin(a), y, r * Math.cos(a)];
  };
  const half = height / 2;
  return weave(
    [
      (right, down) => [spot(right, radius, down === 0 ? half : -half), spot(right, 1, 0)],
      (right, down) => [spot(right, radius * down, half), [0, 1, 0]],
      (right, down) => [spot(columns - right, radius * down, -half), [0, -1, 0]],
    ],
    columns,
    1,
  );
}

/** The same solid lying on its back: what was up faces the front. */
export function tipped(solid: Solid): Solid {
  const tip = (from: Float32Array) => {
    const to = new Float32Array(from.length);
    for (let i = 0; i < from.length; i += 3) {
      to[i] = from[i] ?? 0;
      to[i + 1] = -(from[i + 2] ?? 0);
      to[i + 2] = from[i + 1] ?? 0;
    }
    return to;
  };
  return { ...solid, spots: tip(solid.spots), slants: tip(solid.slants) };
}

/** A profile turned on a lathe. */
export function turned(profile: readonly Flat[], columns = 48): Solid {
  const ways = profile.slice(1).map(([x, y], i): Flat => {
    const [px, py] = profile[i] ?? [0, 0];
    return [y - py, px - x];
  });
  // A corner of the profile faces between its two sides.
  const slants = profile.map((_, i) => {
    const before = ways[i - 1] ?? [0, 0];
    const after = ways[i] ?? [0, 0];
    return unit([before[0] + after[0], before[1] + after[1], 0]);
  });
  return weave(
    [
      (at, step) => {
        const a = (step / columns) * Math.PI * 2;
        const [x, y] = profile[at] ?? [0, 0];
        const [out, up] = slants[at] ?? [0, 0];
        return [
          [x * Math.sin(a), y, x * Math.cos(a)],
          [out * Math.sin(a), up, out * Math.cos(a)],
        ];
      },
    ],
    profile.length - 1,
    columns,
  );
}
