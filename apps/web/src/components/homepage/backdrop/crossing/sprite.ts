export type Turned = { readonly toward: string; readonly away: string };
export type Placed = { readonly x: number; readonly y: number; readonly rows: string };
export type Facing = keyof Turned;
export type Theme = "light" | "dark";

export type Rgb = readonly [number, number, number];
export type Inks = Readonly<Record<string, Rgb>>;

export const SPRITE_WIDTH = 32;
export const SPRITE_HEIGHT = 46;
/** The point between the feet. */
export const FOOT = { x: 16, y: 42 } as const;

/** One picture of a person in art pixels, RGBA. */
export class Sprite {
  readonly data = new Uint8ClampedArray(SPRITE_WIDTH * SPRITE_HEIGHT * 4);

  put(rows: string, x: number, y: number, inks: Inks, without: readonly number[] = []): void {
    const lines = rows.split("\n").slice(1);
    let top = y;
    lines.forEach((line, index) => {
      if (without.includes(index)) return;
      for (let column = 0; column < line.length; column++) {
        const ink = inks[line.charAt(column)];
        if (ink) this.dot(x + column, top, ink);
      }
      top += 1;
    });
  }

  /** Rings the drawing with a darker shade of whatever each outline pixel touches. */
  outline(depth: number): void {
    const from = new Uint8ClampedArray(this.data);
    const at = (x: number, y: number) =>
      x < 0 || y < 0 || x >= SPRITE_WIDTH || y >= SPRITE_HEIGHT ? 0 : (from[index(x, y) + 3] ?? 0);
    for (let y = 0; y < SPRITE_HEIGHT; y++) {
      for (let x = 0; x < SPRITE_WIDTH; x++) {
        if (at(x, y) > 0) continue;
        const beside = SIDES.find(([dx, dy]) => at(x + dx, y + dy) > 0);
        if (!beside) continue;
        const i = index(x + beside[0], y + beside[1]);
        const shade = (channel: number) => (from[i + channel] ?? 0) * depth;
        this.dot(x, y, [shade(0), shade(1), shade(2)]);
      }
    }
  }

  private dot(x: number, y: number, [r, g, b]: Rgb): void {
    if (x < 0 || y < 0 || x >= SPRITE_WIDTH || y >= SPRITE_HEIGHT) return;
    this.data.set([r, g, b, 255], index(x, y));
  }
}

const SIDES = [
  [0, 1],
  [1, 0],
  [-1, 0],
  [0, -1],
] as const;

const index = (x: number, y: number) => (y * SPRITE_WIDTH + x) * 4;

export function hex(color: string): Rgb {
  const channel = (at: number) => Number.parseInt(color.slice(at, at + 2), 16);
  return [channel(1), channel(3), channel(5)];
}

export const grey = (value: number): Rgb => [value, value, value];
