export type Rgb = readonly [r: number, g: number, b: number];

/** What a pixel of a street is. */
export const SKY = 0;
export const CITY = 1;
export const ROAD = 2;
export const FAR_CITY = 3;

/** A laid-out street in flat colours. Colours are 0 to 255, three to a pixel. */
export type Scene = {
  readonly columns: number;
  readonly rows: number;
  /** The row the road starts on. */
  readonly kerb: number;
  readonly ground: Uint8Array;
  readonly surface: Float32Array;
  /** The light that shines at a pixel, or 0. */
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

export type Level = (id: number) => number;

/** The pixels of each light in a scene that is bright enough to light anything but itself. */
export function lampPixels(
  { light }: Scene,
  dim: ReadonlySet<number>,
): ReadonlyMap<number, readonly number[]> {
  const lamps = new Map<number, number[]>();
  for (const [at, id] of light.entries()) {
    if (id === 0 || dim.has(id)) continue;
    const own = lamps.get(id);
    if (own) own.push(at);
    else lamps.set(id, [at]);
  }
  return lamps;
}

/** A dark print behind a tube is not a lamp of its own, so its colour is only brightened this far. */
const BRIGHTEN = 1.6;

/** The one colour these pixels throw on what is around them: the vivid, bright one there is most of. */
export function throwColor(shine: Float32Array, pixels: readonly number[]): Rgb {
  const seen = new Map<number, { weight: number; rgb: Rgb }>();
  for (const at of pixels) {
    const rgb = [
      Math.min(255, shine[at * 3] ?? 0),
      Math.min(255, shine[at * 3 + 1] ?? 0),
      Math.min(255, shine[at * 3 + 2] ?? 0),
    ] as const;
    const most = Math.max(...rgb);
    const weight = (most / 255) ** 3 * (0.12 + (most - Math.min(...rgb)) / 255);
    const key = Math.round(rgb[0]) * 2 ** 16 + Math.round(rgb[1]) * 2 ** 8 + Math.round(rgb[2]);
    const known = seen.get(key);
    if (known) known.weight += weight;
    else seen.set(key, { weight, rgb });
  }
  let best = { weight: -1, rgb: [0, 0, 0] as Rgb };
  for (const color of seen.values()) if (color.weight > best.weight) best = color;
  const most = Math.max(1, ...best.rgb);
  const peak = Math.min(255, most * BRIGHTEN);
  const full = (value: number) => Math.max(0, peak * (1 - ((most - value) / most) * 1.18));
  return [full(best.rgb[0]), full(best.rgb[1]), full(best.rgb[2])];
}
