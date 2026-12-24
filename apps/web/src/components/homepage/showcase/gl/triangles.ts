import type { Flat } from "./outline";

/*! @license
 * Adapted from earcut, https://github.com/mapbox/earcut
 *
 * ISC License
 *
 * Copyright (c) 2026, Mapbox
 *
 * Permission to use, copy, modify, and/or distribute this software for any purpose
 * with or without fee is hereby granted, provided that the above copyright notice
 * and this permission notice appear in all copies.
 *
 * THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
 * REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
 * FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
 * INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
 * OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
 * TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
 * THIS SOFTWARE.
 */

// The outlines here never cross themselves, so what earcut has for those is left out.
class Corner {
  readonly i: number;
  readonly x: number;
  readonly y: number;
  prev: Corner = this;
  next: Corner = this;
  left: Corner | undefined;
  right: Corner | undefined;

  constructor(i: number, x: number, y: number) {
    this.i = i;
    this.x = x;
    this.y = y;
  }

  follow(prev: Corner): this {
    this.next = prev.next;
    this.prev = prev;
    prev.next.prev = this;
    prev.next = this;
    return this;
  }

  remove(): void {
    this.next.prev = this.prev;
    this.prev.next = this.next;
    if (this.left) this.left.right = this.right;
    if (this.right) this.right.left = this.left;
  }
}

const area = (p: Corner, q: Corner, r: Corner): number =>
  (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);

const same = (a: Corner, b: Corner): boolean => a.x === b.x && a.y === b.y;

function inTriangle(a: Flat, b: Flat, c: Flat, p: Corner): boolean {
  const side = (from: Flat, to: Flat) =>
    (from[0] - p.x) * (to[1] - p.y) >= (to[0] - p.x) * (from[1] - p.y);
  return side(c, a) && side(a, b) && side(b, c);
}

const at = ({ x, y }: Corner): Flat => [x, y];

function* round(start: Corner): Generator<Corner> {
  let p = start;
  do {
    yield p;
    p = p.next;
  } while (p !== start);
}

function ring(points: readonly Flat[], first: number, clockwise: boolean): Corner | undefined {
  let sum = 0;
  let [bx, by] = points.at(-1) ?? [0, 0];
  for (const [x, y] of points) {
    sum += (bx - x) * (y + by);
    bx = x;
    by = y;
  }
  const corners = points.map(([x, y], i) => new Corner(first + i, x, y));
  if (clockwise !== sum > 0) corners.reverse();
  let last: Corner | undefined;
  for (const corner of corners) last = last ? corner.follow(last) : corner;
  if (last && same(last, last.next)) {
    last.remove();
    last = last.next;
  }
  return last;
}

function straighten(start: Corner, stop = start): Corner {
  let p = start;
  let end = stop;
  let again = false;
  do {
    again = false;
    if (same(p, p.next) || area(p.prev, p, p.next) === 0) {
      p.remove();
      p = p.prev;
      end = p;
      if (p === p.next) break;
      again = true;
    } else {
      p = p.next;
    }
  } while (again || p !== end);
  return end;
}

function bridgeTo(hole: Corner, outline: Corner): Corner | undefined {
  const { x: hx, y: hy } = hole;
  let qx = -Infinity;
  let found: Corner | undefined;
  for (const p of round(outline)) {
    if (hy <= p.y && hy >= p.next.y && p.next.y !== p.y) {
      const x = p.x + ((hy - p.y) * (p.next.x - p.x)) / (p.next.y - p.y);
      if (x <= hx && x > qx) {
        qx = x;
        found = p.x < p.next.x ? p : p.next;
      }
    }
  }
  if (!found) return undefined;
  const m = found;
  let least = Infinity;
  const [low, high]: readonly [Flat, Flat] = [
    [hy < m.y ? hx : qx, hy],
    [hy < m.y ? qx : hx, hy],
  ];
  for (const p of round(m)) {
    if (hx > p.x && p.x >= m.x && inTriangle(low, at(m), high, p)) {
      const slope = Math.abs(hy - p.y) / (hx - p.x);
      const inside =
        area(p.prev, p, p.next) < 0
          ? area(p, hole, p.next) >= 0 && area(p, p.prev, hole) >= 0
          : area(p, hole, p.prev) < 0 || area(p, p.next, hole) < 0;
      if (inside && (slope < least || (slope === least && p.x > found.x))) {
        found = p;
        least = slope;
      }
    }
  }
  return found;
}

function join(outline: Corner, hole: Corner): Corner {
  const a = bridgeTo(hole, outline);
  if (!a) return outline;
  const back = new Corner(a.i, a.x, a.y);
  const end = new Corner(hole.i, hole.x, hole.y);
  const { next } = a;
  const { prev } = hole;
  a.next = hole;
  hole.prev = a;
  back.next = next;
  next.prev = back;
  end.next = back;
  back.prev = end;
  prev.next = end;
  end.prev = prev;
  straighten(end, end.next);
  return straighten(a, a.next);
}

function isEar(ear: Corner): boolean {
  const { prev: a, next: c } = ear;
  if (area(a, ear, c) >= 0) return false;
  const low = [Math.min(a.x, ear.x, c.x), Math.min(a.y, ear.y, c.y)] as const;
  const high = [Math.max(a.x, ear.x, c.x), Math.max(a.y, ear.y, c.y)] as const;
  const spots = [at(a), at(ear), at(c)] as const;
  const blocks = (p: Corner) =>
    p.y >= low[1] &&
    p.y <= high[1] &&
    p !== a &&
    p !== c &&
    !same(p, a) &&
    inTriangle(...spots, p) &&
    area(p.prev, p, p.next) >= 0;
  for (let p = ear.left; p && p.x >= low[0]; p = p.left) if (blocks(p)) return false;
  for (let p = ear.right; p && p.x <= high[0]; p = p.right) if (blocks(p)) return false;
  return true;
}

export function triangles(points: readonly Flat[], lengths: readonly number[]): number[] {
  const cut: number[] = [];
  let first = 0;
  let whole: Corner | undefined;
  const lefts: Corner[] = [];
  for (const length of lengths) {
    const start = ring(points.slice(first, first + length), first, first === 0);
    first += length;
    if (!start) continue;
    let left = start;
    for (const p of round(start)) if (p.x < left.x || (p.x === left.x && p.y < left.y)) left = p;
    if (whole) lefts.push(left);
    else whole = start;
  }
  if (!whole) return cut;
  for (const hole of lefts.toSorted((a, b) => a.x - b.x || a.y - b.y)) whole = join(whole, hole);

  const across = [...round(whole)].toSorted((a, b) => a.x - b.x);
  for (const [i, corner] of across.entries()) {
    corner.left = across[i - 1];
    corner.right = across[i + 1];
  }
  let ear = whole;
  let stop = ear;
  let tidied = false;
  while (ear.prev !== ear.next) {
    const { prev, next } = ear;
    if (isEar(ear)) {
      cut.push(prev.i, ear.i, next.i);
      ear.remove();
      ear = next.next;
      stop = ear;
      continue;
    }
    ear = next;
    if (ear === stop) {
      if (tidied) break;
      tidied = true;
      ear = straighten(ear);
      stop = ear;
    }
  }
  return cut;
}
