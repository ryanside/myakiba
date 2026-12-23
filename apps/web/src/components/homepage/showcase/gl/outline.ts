export type Flat = readonly [x: number, y: number];

/** A stretch of an outline: where it is at `t`, from 0 to 1, and how many steps it takes. */
type Stretch = { readonly at: (t: number) => Flat; readonly steps: (fine: number) => number };

const same = (a: Flat, b: Flat) => a[0] === b[0] && a[1] === b[1];

/** A flat outline to cut a part from, drawn as on a canvas. */
export class Outline {
  readonly holes: Outline[] = [];
  private readonly stretches: Stretch[] = [];
  private pen: Flat = [0, 0];

  private go(end: Flat, at: Stretch["at"], steps: Stretch["steps"] = (fine) => fine): void {
    this.stretches.push({ at, steps });
    this.pen = end;
  }

  moveTo(x: number, y: number): void {
    this.pen = [x, y];
  }

  lineTo(x: number, y: number): void {
    const from = this.pen;
    const to: Flat = [x, y];
    this.go(
      to,
      (t) => (t === 0 ? from : to),
      () => 1,
    );
  }

  quadraticCurveTo(ax: number, ay: number, x: number, y: number): void {
    const from = this.pen;
    this.go([x, y], (t) => {
      const u = 1 - t;
      const blend = (a: number, b: number, c: number) => u * u * a + 2 * u * t * b + t * t * c;
      return [blend(from[0], ax, x), blend(from[1], ay, y)];
    });
  }

  bezierCurveTo(ax: number, ay: number, bx: number, by: number, x: number, y: number): void {
    const from = this.pen;
    this.go([x, y], (t) => {
      const u = 1 - t;
      const blend = (a: number, b: number, c: number, d: number) =>
        u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
      return [blend(from[0], ax, bx, x), blend(from[1], ay, by, y)];
    });
  }

  /** Part of a circle, against the clock. A line leads up to it. */
  arc(x: number, y: number, r: number, from: number, to: number): void {
    const at = (t: number): Flat => {
      const a = from + t * (to - from);
      return [x + r * Math.cos(a), y + r * Math.sin(a)];
    };
    const start = at(0);
    if (this.stretches.length > 0 && !same(start, this.pen)) this.lineTo(...start);
    this.go(at(1), at, (fine) => fine * 2);
  }

  closePath(): void {
    const start = this.stretches[0]?.at(0);
    if (start && !same(start, this.pen)) this.lineTo(...start);
  }

  /** The corners all the way round, with `fine` steps to a curve. */
  points(fine = 12): Flat[] {
    const points: Flat[] = [];
    for (const { at, steps } of this.stretches) {
      const count = steps(fine);
      for (let i = 0; i <= count; i++) {
        const point = at(i / count);
        const last = points.at(-1);
        if (!last || !same(last, point)) points.push(point);
      }
    }
    return points;
  }
}
