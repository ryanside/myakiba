/** A 4 by 4 matrix, column by column. */
export type Matrix = [
  ...[number, number, number, number],
  ...[number, number, number, number],
  ...[number, number, number, number],
  ...[number, number, number, number],
];

export type Vector = readonly [x: number, y: number, z: number];

export const minus = (a: Vector, b: Vector): Vector => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: Vector, b: Vector): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vector, b: Vector): Vector => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
export function unit(a: Vector): Vector {
  const length = Math.hypot(...a) || 1;
  return [a[0] / length, a[1] / length, a[2] / length];
}

export const unmoved = (): Matrix => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];

/** Where a point of a thing stands once the thing is put somewhere. */
export const placed = (m: Matrix, [x, y, z]: Vector): Vector => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
];

/** The way back from where a matrix puts things. It takes the ones that only place, turn and scale. */
export function undo(m: Matrix): Matrix {
  const a = m[5] * m[10] - m[6] * m[9];
  const b = m[6] * m[8] - m[4] * m[10];
  const c = m[4] * m[9] - m[5] * m[8];
  const size = 1 / (m[0] * a + m[1] * b + m[2] * c);
  const back = unmoved();
  back[0] = a * size;
  back[1] = (m[2] * m[9] - m[1] * m[10]) * size;
  back[2] = (m[1] * m[6] - m[2] * m[5]) * size;
  back[4] = b * size;
  back[5] = (m[0] * m[10] - m[2] * m[8]) * size;
  back[6] = (m[2] * m[4] - m[0] * m[6]) * size;
  back[8] = c * size;
  back[9] = (m[1] * m[8] - m[0] * m[9]) * size;
  back[10] = (m[0] * m[5] - m[1] * m[4]) * size;
  const [x, y, z] = placed(back, [m[12], m[13], m[14]]);
  back[12] = -x;
  back[13] = -y;
  back[14] = -z;
  return back;
}

export type Reach = { readonly low: Vector; readonly high: Vector };

/** The box that a row of points, three numbers each, fits in. */
export function reach(spots: ArrayLike<number>): Reach {
  const low: [number, number, number] = [Infinity, Infinity, Infinity];
  const high: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < spots.length; i += 3) {
    for (const side of [0, 1, 2] as const) {
      const at = spots[i + side] ?? 0;
      if (at < low[side]) low[side] = at;
      if (at > high[side]) high[side] = at;
    }
  }
  return { low, high };
}

export class Triple {
  x: number;
  y: number;
  z: number;

  constructor(all: number) {
    this.x = all;
    this.y = all;
    this.z = all;
  }

  set(x: number, y: number, z: number): void {
    this.x = x;
    this.y = y;
    this.z = z;
  }

  setScalar(all: number): void {
    this.set(all, all, all);
  }
}
