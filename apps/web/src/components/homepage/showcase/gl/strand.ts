import { weave } from "./solids";
import type { Solid } from "./solids";
import { smooth } from "./plates";
import { cross, dot, minus, unit } from "./space";
import type { Vector } from "./space";

type Curve = (t: number) => Vector;

const far = (a: Vector, b: Vector) => Math.hypot(...minus(a, b));

/** A line through every point, with rounder turns where the points lie further apart (a centripetal
    Catmull-Rom curve). */
function through(points: readonly Vector[]): Curve {
  const beyond = (end?: Vector, inner?: Vector): Vector =>
    end && inner
      ? [2 * end[0] - inner[0], 2 * end[1] - inner[1], 2 * end[2] - inner[2]]
      : [0, 0, 0];
  const [first, second] = points;
  const all = [beyond(first, second), ...points, beyond(points.at(-1), points.at(-2))];
  return (t) => {
    const last = points.length - 2;
    const along = t * (points.length - 1);
    const from = Math.min(last, Math.floor(along));
    const w = along - from;
    const [a = [0, 0, 0], b = a, c = b, d = c] = all.slice(from, from + 4);
    const gap = Math.sqrt(far(b, c));
    const before = Math.sqrt(far(a, b));
    const after = Math.sqrt(far(c, d));
    const side = (axis: 0 | 1 | 2) => {
      const [p, q, r, s] = [a[axis], b[axis], c[axis], d[axis]];
      const start = ((q - p) / before - (r - p) / (before + gap) + (r - q) / gap) * gap;
      const end = ((r - q) / gap - (s - q) / (gap + after) + (s - r) / after) * gap;
      return (
        q +
        start * w +
        (3 * r - 3 * q - 2 * start - end) * w * w +
        (2 * q - 2 * r + start + end) * w * w * w
      );
    };
    return [side(0), side(1), side(2)];
  };
}

/** The same curve at an even pace. */
function paced(curve: Curve): (u: number) => number {
  const parts = 200;
  const lengths = [0];
  let from = curve(0);
  for (let i = 1; i <= parts; i++) {
    const to = curve(i / parts);
    lengths.push((lengths.at(-1) ?? 0) + far(from, to));
    from = to;
  }
  return (u) => {
    const goal = u * (lengths.at(-1) ?? 0);
    const i = Math.max(
      0,
      lengths.findLastIndex((length) => length <= goal),
    );
    const low = lengths[i] ?? 0;
    const high = lengths[i + 1];
    return high === undefined ? 1 : (i + (goal - low) / (high - low)) / parts;
  };
}

function turnedAbout(axis: Vector, angle: number, v: Vector): Vector {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const side = cross(axis, v);
  const along = dot(axis, v) * (1 - c);
  return [
    v[0] * c + side[0] * s + axis[0] * along,
    v[1] * c + side[1] * s + axis[1] * along,
    v[2] * c + side[2] * s + axis[2] * along,
  ];
}

/** A soft strand along a line of points: a tail, a handle. `width` says how thick it is at `t`. */
export function strand(
  points: readonly Vector[],
  width: (t: number) => number,
  { sides = 18, steps = 36 } = {},
): Solid {
  const curve = through(points);
  const pace = paced(curve);
  let before: Vector | undefined;
  let up: Vector = [0, 0, 0];
  const rings = Array.from({ length: steps + 1 }, (_, i) => {
    const t = pace(i / steps);
    const way = unit(minus(curve(Math.min(1, t + 0.0001)), curve(Math.max(0, t - 0.0001))));
    if (before) {
      // The ring turns with the strand and never twists round it.
      const axis = cross(before, way);
      if (Math.hypot(...axis) > Number.EPSILON)
        up = turnedAbout(unit(axis), Math.acos(Math.min(1, Math.max(-1, dot(before, way)))), up);
    } else {
      const sizes = way.map(Math.abs);
      const least = sizes.lastIndexOf(Math.min(...sizes));
      const flat = unit(
        cross(way, [Number(least === 0), Number(least === 1), Number(least === 2)]),
      );
      up = cross(way, flat);
    }
    before = way;
    return { at: curve(t), up, side: cross(way, up), r: Math.max(0.0005, width(i / steps)) };
  });
  return smooth(
    weave(
      [
        (step, turn) => {
          const { at, up: a, side: b, r } = rings[step] ?? { at: [0, 0, 0], up, side: up, r: 0 };
          const angle = (turn / sides) * Math.PI * 2;
          const [x, y] = [Math.cos(angle) * r, Math.sin(angle) * r];
          return [
            [at[0] + a[0] * x + b[0] * y, at[1] + a[1] * x + b[1] * y, at[2] + a[2] * x + b[2] * y],
            [0, 0, 0],
          ];
        },
      ],
      steps,
      sides,
    ),
  );
}
