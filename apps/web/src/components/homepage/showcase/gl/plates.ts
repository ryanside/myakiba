import type { Flat, Outline } from "./outline";
import { cornersOf } from "./solids";
import type { Solid } from "./solids";
import { triangles } from "./triangles";

/** Parts cut from a flat outline. */

/** `Math.hypot` rounds the last digit another way, and that digit picks between equal cuts. */
const square = (x: number, y: number) => x * x + y * y;

/** Two points this near, for their distance from the middle, are one. */
const NEAR = 1e-10;

function merged(points: readonly Flat[]): Flat[] {
  const apart = (a: Flat, b: Flat) =>
    Math.hypot(a[0] - b[0], a[1] - b[1]) >
    NEAR * Math.max(...[...a, ...b].map((side) => Math.abs(side)));
  const kept: Flat[] = [];
  for (const point of points) {
    const last = kept.at(-1);
    if (!last || apart(last, point)) kept.push(point);
  }
  const [first] = kept;
  const last = kept.at(-1);
  if (first && last && kept.length > 1 && !apart(last, first)) kept.shift();
  return kept;
}

/** The outline runs with the clock seen from the front, and its holes the other way. */
function rings(outline: Outline, fine: number): Flat[][] {
  return [outline, ...outline.holes].map((part, i) => {
    const points = part.points(fine);
    let area = 0;
    let [bx, by] = points.at(-1) ?? [0, 0];
    for (const [x, y] of points) {
      area += bx * y - x * by;
      bx = x;
      by = y;
    }
    return area < 0 === (i === 0) ? points : points.toReversed();
  });
}

/** Which way a corner goes, and how far, when both its edges move out by one. */
function outwards(at: Flat, before: Flat, after: Flat): Flat {
  const [ax, ay] = [at[0] - before[0], at[1] - before[1]];
  const [bx, by] = [after[0] - at[0], after[1] - at[1]];
  const long = Math.sqrt(square(ax, ay));
  const next = Math.sqrt(square(bx, by));
  const turn = ax * by - ay * bx;
  // The edges run on in one line.
  if (Math.abs(turn) <= Number.EPSILON) return [-ay / long, ax / long];
  const [fromX, fromY] = [before[0] - ay / long, before[1] + ax / long];
  const [toX, toY] = [after[0] - by / next, after[1] + bx / next];
  const along = ((toX - fromX) * by - (toY - fromY) * bx) / turn;
  const x = fromX + ax * along - at[0];
  const y = fromY + ay * along - at[1];
  // A sharp corner does not run off.
  const less = Math.max(1, Math.sqrt(square(x, y) / 2));
  return [x / less, y / less];
}

/** The slant of each face, three numbers for every three corners. */
function waysOf(spots: Float32Array, faces: ArrayLike<number>): Float64Array {
  const ways = new Float64Array(faces.length);
  const side = (corner: number, axis: number) => spots[(faces[corner] ?? 0) * 3 + axis] ?? 0;
  for (let i = 0; i < faces.length; i += 3) {
    const bx = side(i + 1, 0);
    const by = side(i + 1, 1);
    const bz = side(i + 1, 2);
    const cx = side(i + 2, 0) - bx;
    const cy = side(i + 2, 1) - by;
    const cz = side(i + 2, 2) - bz;
    const ax = side(i, 0) - bx;
    const ay = side(i, 1) - by;
    const az = side(i, 2) - bz;
    ways[i] = cy * az - cz * ay;
    ways[i + 1] = cz * ax - cx * az;
    ways[i + 2] = cx * ay - cy * ax;
  }
  return ways;
}

/** Makes every arrow one long. */
function even<Arrows extends Float32Array | Float64Array>(arrows: Arrows): Arrows {
  for (let i = 0; i < arrows.length; i += 3) {
    const x = arrows[i] ?? 0;
    const y = arrows[i + 1] ?? 0;
    const z = arrows[i + 2] ?? 0;
    const size = Math.sqrt(square(x, y) + z * z) || 1;
    arrows[i] = x / size;
    arrows[i + 1] = y / size;
    arrows[i + 2] = z / size;
  }
  return arrows;
}

/** The same shape shaded round: every corner faces between the faces it belongs to. */
export function smooth(solid: Solid): Solid {
  const { spots, corners } = solid;
  const ways = waysOf(spots, corners);
  const slants = new Float32Array(spots.length);
  for (const [i, at] of corners.entries())
    for (const axis of [0, 1, 2])
      slants[at * 3 + axis] = (slants[at * 3 + axis] ?? 0) + (ways[i - (i % 3) + axis] ?? 0);
  return { ...solid, slants: even(slants) };
}

/** The same shape shaded flat: no two faces share a corner. */
export function faceted(solid: Solid): Solid {
  const { corners } = solid;
  const loose = (from: Float32Array, size: number) => {
    const out = new Float32Array(corners.length * size);
    for (const [i, at] of corners.entries())
      for (let axis = 0; axis < size; axis++) out[i * size + axis] = from[at * size + axis] ?? 0;
    return out;
  };
  const ways = even(waysOf(solid.spots, corners));
  const slants = new Float32Array(corners.length * 3);
  for (let i = 0; i < corners.length; i++)
    for (let axis = 0; axis < 3; axis++) slants[i * 3 + axis] = ways[i - (i % 3) + axis] ?? 0;
  return {
    ...solid,
    spots: loose(solid.spots, 3),
    places: loose(solid.places, 2),
    slants,
    corners: cornersOf(corners.length, [...corners.keys()]),
  };
}

/** Round edges are shaded round, corners stay corners: faces that meet at less than `crease` share a slant. */
function creased(spots: Float32Array, faces: Uint32Array, crease: number): Solid {
  const ways = even(waysOf(spots, faces));
  // The faces round each spot, one spot's after the other's.
  const starts = new Uint32Array(spots.length / 3 + 1);
  for (const at of faces) starts[at + 1] = (starts[at + 1] ?? 0) + 1;
  for (let i = 1; i < starts.length; i++) starts[i] = (starts[i] ?? 0) + (starts[i - 1] ?? 0);
  const next = new Uint32Array(starts);
  const round = new Uint32Array(faces.length);
  for (let i = 0; i < faces.length; i++) {
    const at = faces[i] ?? 0;
    const slot = next[at] ?? 0;
    round[slot] = i - (i % 3);
    next[at] = slot + 1;
  }
  const least = Math.cos(crease);
  const corners = new Uint32Array(faces.length);
  const slants = new Float32Array(faces.length * 3);
  const own = new Uint32Array(faces.length);
  /** One more than the last corner made at each spot, and for each corner the one made there before it. */
  const latest = new Uint32Array(starts.length);
  const earlier = new Uint32Array(faces.length);
  let made = 0;
  for (let i = 0; i < faces.length; i++) {
    const at = faces[i] ?? 0;
    const face = i - (i % 3);
    const fx = ways[face] ?? 0;
    const fy = ways[face + 1] ?? 0;
    const fz = ways[face + 2] ?? 0;
    let x = 0;
    let y = 0;
    let z = 0;
    const end = starts[at + 1] ?? 0;
    for (let k = starts[at] ?? 0; k < end; k++) {
      const other = round[k] ?? 0;
      const ox = ways[other] ?? 0;
      const oy = ways[other + 1] ?? 0;
      const oz = ways[other + 2] ?? 0;
      if (fx * ox + fy * oy + fz * oz > least) {
        x += ox;
        y += oy;
        z += oz;
      }
    }
    const size = Math.sqrt(square(x, y) + z * z) || 1;
    x = Math.fround(x / size);
    y = Math.fround(y / size);
    z = Math.fround(z / size);
    let corner = latest[at] ?? 0;
    while (
      corner !== 0 &&
      (slants[corner * 3 - 3] !== x || slants[corner * 3 - 2] !== y || slants[corner * 3 - 1] !== z)
    )
      corner = earlier[corner - 1] ?? 0;
    if (corner === 0) {
      own[made] = at;
      earlier[made] = latest[at] ?? 0;
      slants[made * 3] = x;
      slants[made * 3 + 1] = y;
      slants[made * 3 + 2] = z;
      made += 1;
      corner = made;
      latest[at] = made;
    }
    corners[i] = corner - 1;
  }
  const out = new Float32Array(made * 3);
  for (let i = 0; i < out.length; i++)
    out[i] = spots[(own[Math.floor(i / 3)] ?? 0) * 3 + (i % 3)] ?? 0;
  return {
    spots: out,
    slants: slants.slice(0, made * 3),
    places: new Float32Array(made * 2),
    corners: cornersOf(made, corners),
  };
}

/** Steps to a curve, and to a round edge. */
const FINE = 28;
const EDGE = 4;

/** A plate cut from an outline, `depth` thick and centred, with its edges rounded inwards by `bevel`. */
export function plate(outline: Outline, depth: number, bevel = 0.02): Solid {
  const parts = rings(outline, FINE).map(merged);
  const points = parts.flat();
  const ways = parts.flatMap((ring) =>
    ring.map((at, i) => outwards(at, ring.at(i - 1) ?? at, ring[(i + 1) % ring.length] ?? at)),
  );
  const half = depth / 2;
  /** How far out the outline is at each height. */
  const curve =
    bevel > 0
      ? Array.from({ length: EDGE + 1 }, (_, i) => {
          const a = ((i / EDGE) * Math.PI) / 2;
          return [bevel * Math.sin(a) - bevel, half - bevel + bevel * Math.cos(a)] as const;
        })
      : [[0, half] as const];
  const layers = [...curve.map(([out, z]) => [out, -z] as const), ...curve.toReversed()];
  const moved =
    (out: number) =>
    (at: Flat, i: number): Flat => {
      const [wx, wy] = ways[i] ?? [0, 0];
      return [at[0] + wx * out, at[1] + wy * out];
    };
  const spots = new Float32Array(layers.length * points.length * 3);
  let to = 0;
  for (const [out, z] of layers) {
    for (const [x, y] of points.map(moved(out))) {
      spots[to] = x;
      spots[to + 1] = y;
      spots[to + 2] = z;
      to += 3;
    }
  }

  const lid = triangles(
    points.map(moved(-bevel)),
    parts.map((ring) => ring.length),
  );
  const count = points.length;
  const top = count * (layers.length - 1);
  const faces = new Uint32Array(lid.length * 2 + top * 6);
  faces.set(lid.toReversed());
  faces.set(
    lid.map((at) => at + top),
    lid.length,
  );
  let face = lid.length * 2;
  let first = 0;
  for (const { length } of parts) {
    for (let i = 0; i < length; i++) {
      const before = first + ((i + length - 1) % length);
      for (let up = 0; up < top; up += count) {
        const a = first + i + up;
        const b = before + up;
        faces[face] = a;
        faces[face + 1] = b;
        faces[face + 2] = a + count;
        faces[face + 3] = b;
        faces[face + 4] = b + count;
        faces[face + 5] = a + count;
        face += 6;
      }
    }
    first += length;
  }
  return creased(spots, faces, 0.6);
}

/** A flat part with no thickness. */
export function cutout(outline: Outline): Solid {
  const parts = rings(outline, 20);
  const points = parts.flat();
  const lengths = parts.map((ring) => ring.length);
  return {
    spots: new Float32Array(points.flatMap(([x, y]) => [x, y, 0])),
    slants: new Float32Array(points.flatMap(() => [0, 0, 1])),
    places: new Float32Array(points.length * 2),
    corners: cornersOf(points.length, triangles(points, lengths)),
  };
}

/** Lays a picture this wide and tall over the front of a flat part, middle on middle. */
export function pictured(solid: Solid, wide: number, tall: number): Solid {
  const places = solid.places.map((_, i) => {
    const at = solid.spots[Math.floor(i / 2) * 3 + (i % 2)] ?? 0;
    return at / (i % 2 === 0 ? wide : tall) + 0.5;
  });
  return { ...solid, places };
}
