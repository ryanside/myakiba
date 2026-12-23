/** The corner in its own dots, as deep as it is on a wide page. The town stands on the kerb, and the
    road runs from there down. */
export const CORNER = { width: 491, height: 515, kerb: { light: 243, dark: 235 } } as const;

export type Theme = keyof typeof CORNER.kerb;
export type Rgb = readonly [r: number, g: number, b: number];

/** The colour this share of the way from one to another. */
export const between = (from: Rgb, to: Rgb, share: number): Rgb => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];

/** Lights that lie over one another on a picture, added up once and then read dot by dot. */
export class Lights {
  readonly #width: number;
  readonly #height: number;
  /** Red, green, blue and their weight at every dot. */
  readonly #hues: Float32Array;
  readonly #sums: Float32Array;

  constructor(width: number, height: number) {
    this.#width = width;
    this.#height = height;
    this.#hues = new Float32Array(width * height * 4);
    this.#sums = new Float32Array(width * height);
  }

  /** The strongest light gives most of a dot's colour, so two meet in a clean edge, not in grey. */
  add(x: number, y: number, color: Rgb, level: number): void {
    const at = y * this.#width + x;
    const weight = level ** 2.2;
    for (let c = 0; c < 3; c++) {
      this.#hues[at * 4 + c] = (this.#hues[at * 4 + c] ?? 0) + (color[c] ?? 0) * weight;
    }
    this.#hues[at * 4 + 3] = (this.#hues[at * 4 + 3] ?? 0) + weight;
    this.#sums[at] = (this.#sums[at] ?? 0) + level ** 1.6;
  }

  /** How strong the light is, from 0 to 1. It goes on past the picture's edges. */
  level(x: number, y: number): number {
    return Math.min(1, (this.#sums[this.#at(x, y)] ?? 0) ** 0.625);
  }

  color(x: number, y: number): Rgb {
    const at = this.#at(x, y) * 4;
    const weight = this.#hues[at + 3] ?? 0;
    if (weight === 0) return [0, 0, 0];
    const tone = (c: number) =>
      Math.min(255, Math.round((this.#hues[at + c] ?? 0) / weight / 20) * 20);
    return [tone(0), tone(1), tone(2)];
  }

  #at(x: number, y: number): number {
    const row = Math.max(0, Math.min(this.#height - 1, Math.floor(y)));
    return row * this.#width + Math.min(this.#width - 1, Math.floor(x));
  }
}
