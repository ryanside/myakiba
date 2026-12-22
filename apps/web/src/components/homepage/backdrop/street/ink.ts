/** The street as pixels: ink where the city is, and a sign's own colours where it is lit. */

export const COLUMNS = 467;
export const ROWS = 311;

/** An ordered dither's thresholds, eight by eight. */
const BAYER = [
  0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28,
  52, 20, 62, 30, 54, 22, 3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7,
  39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21,
];

const bayer = (x: number, y: number) => ((BAYER[(y % 8) * 8 + (x % 8)] ?? 0) + 0.5) / 64;

/** One pixel as `ImageData` lays it out. */
const pack = (r: number, g: number, b: number, a: number) =>
  a * 2 ** 24 + b * 2 ** 16 + g * 2 ** 8 + r;

export type Sign = { readonly id: number; readonly pixels: Uint32Array; readonly glow: Glow };

/** The light a sign throws on what is around it. */
type Glow = {
  readonly pixels: Uint32Array;
  readonly strength: Float32Array;
  readonly color: number;
};

export type Plate = {
  readonly photo: Uint32Array;
  readonly tone: Uint8ClampedArray;
  readonly city: Uint8Array;
  readonly signs: readonly Sign[];
};

const GLOW_REACH = 26;
const GLOW_ALPHA = 112;

const TONE_CHANNEL = 1;
const CITY_CHANNEL = 2;

function readPixels(image: HTMLImageElement): Uint8ClampedArray<ArrayBuffer> {
  const canvas = document.createElement("canvas");
  canvas.width = COLUMNS;
  canvas.height = ROWS;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(COLUMNS * ROWS * 4);
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, COLUMNS, ROWS).data;
}

function readSign(id: number, pixels: readonly number[], photo: Uint8ClampedArray): Sign {
  let [left, right, top, bottom] = [COLUMNS, 0, ROWS, 0];
  const sum = [0, 0, 0];
  for (const at of pixels) {
    const x = at % COLUMNS;
    const y = Math.floor(at / COLUMNS);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    for (let c = 0; c < 3; c++) sum[c] = (sum[c] ?? 0) + (photo[at * 4 + c] ?? 0);
  }
  const reached: number[] = [];
  const strength: number[] = [];
  for (let y = Math.max(0, top - GLOW_REACH); y < Math.min(ROWS, bottom + GLOW_REACH); y++) {
    for (let x = Math.max(0, left - GLOW_REACH); x < Math.min(COLUMNS, right + GLOW_REACH); x++) {
      const dx = Math.max(left - x, 0, x - right);
      const dy = Math.max(top - y, 0, y - bottom);
      const near = 1 - Math.hypot(dx, dy) / GLOW_REACH;
      if (near <= 0) continue;
      reached.push(y * COLUMNS + x);
      strength.push(near * near);
    }
  }
  const mean = sum.map((total) => total / Math.max(1, pixels.length));
  const peak = Math.max(1, ...mean);
  const [r = 0, g = 0, b = 0] = mean.map((channel) => Math.round((channel / peak) * 255));
  return {
    id,
    pixels: Uint32Array.from(pixels),
    glow: {
      pixels: Uint32Array.from(reached),
      strength: Float32Array.from(strength),
      color: pack(r, g, b, GLOW_ALPHA),
    },
  };
}

export function readPlate(photoImage: HTMLImageElement, plateImage: HTMLImageElement): Plate {
  const photo = readPixels(photoImage);
  const plate = readPixels(plateImage);
  const size = COLUMNS * ROWS;
  const tone = new Uint8ClampedArray(size);
  const city = new Uint8Array(size);
  const found = new Map<number, number[]>();
  for (let at = 0; at < size; at++) {
    tone[at] = plate[at * 4 + TONE_CHANNEL] ?? 0;
    city[at] = (plate[at * 4 + CITY_CHANNEL] ?? 0) > 127 ? 1 : 0;
    const id = plate[at * 4] ?? 0;
    if (id === 0) continue;
    const pixels = found.get(id);
    if (pixels) pixels.push(at);
    else found.set(id, [at]);
  }
  return {
    photo: new Uint32Array(photo.buffer),
    tone,
    city,
    signs: [...found]
      .toSorted(([a], [b]) => a - b)
      .map(([id, pixels]) => readSign(id, pixels, photo)),
  };
}

/** Where the street has fully formed and where it has gone: past `solid` it breaks up to `gone`. */
type Edge = { readonly solid: number; readonly gone: number };

export type Edges = { readonly left?: Edge; readonly right?: Edge; readonly bottom: Edge };

export type Light = {
  readonly level: (sign: Sign) => number;
  /** Where the visitor's pointer is, in the street's own pixels. */
  readonly torch: { readonly x: number; readonly y: number; readonly strength: number };
};

const TORCH_RADIUS = 30;

const THRESHOLD = Float32Array.from({ length: COLUMNS * ROWS }, (_, at) =>
  bayer(at % COLUMNS, Math.floor(at / COLUMNS)),
);

const held = (value: number, edge: Edge | undefined) =>
  edge ? (value - edge.gone) / (edge.solid - edge.gone) : 1;

/** How much of the street is left at each pixel. */
export function remainsWithin({ left, right, bottom }: Edges): Float32Array {
  return Float32Array.from({ length: COLUMNS * ROWS }, (_, at) => {
    const x = at % COLUMNS;
    return Math.min(held(x, left), held(x, right), held(Math.floor(at / COLUMNS), bottom));
  });
}

/** The ink alone. It changes only with the theme. */
export function inkOf({ tone, city }: Plate, remains: Float32Array, dark: boolean): Uint32Array {
  const ink = new Uint32Array(COLUMNS * ROWS);
  const color = dark ? pack(255, 255, 255, 98) : pack(0, 0, 0, 102);
  for (let at = 0; at < ink.length; at++) {
    if (city[at] === 0) continue;
    const limit = THRESHOLD[at] ?? 1;
    const kept = remains[at] ?? 0;
    const breakUp = THRESHOLD[at + 3 * COLUMNS + 5] ?? limit;
    if (kept < 1 && kept <= breakUp) continue;
    const value = (tone[at] ?? 0) / 255;
    if (dark ? value > limit + 0.12 : value < limit * 0.95) ink[at] = color;
  }
  return ink;
}

export function paint(
  target: Uint32Array,
  plate: Plate,
  ink: Uint32Array,
  remains: Float32Array,
  dark: boolean,
  { level, torch }: Light,
) {
  target.set(ink);
  const survives = (at: number, limit: number) => (remains[at] ?? 0) > limit;
  const levels = plate.signs.map((sign) => ({ sign, on: level(sign) })).filter(({ on }) => on > 0);

  if (dark) {
    for (const { sign, on } of levels) {
      const { pixels, strength, color } = sign.glow;
      for (const [i, at] of pixels.entries()) {
        const limit = THRESHOLD[at] ?? 1;
        if (target[at] === 0 && (strength[i] ?? 0) * on * 0.5 > limit && survives(at, limit)) {
          target[at] = color;
        }
      }
    }
  }

  for (const { sign, on } of levels) {
    for (const at of sign.pixels) {
      const limit = THRESHOLD[at] ?? 1;
      if (on > limit && survives(at, limit)) target[at] = plate.photo[at] ?? 0;
    }
  }

  if (torch.strength <= 0) return;
  const reach = TORCH_RADIUS;
  for (let y = Math.max(0, Math.floor(torch.y - reach)); y < Math.min(ROWS, torch.y + reach); y++) {
    for (
      let x = Math.max(0, Math.floor(torch.x - reach));
      x < Math.min(COLUMNS, torch.x + reach);
      x++
    ) {
      const at = y * COLUMNS + x;
      if (plate.city[at] === 0) continue;
      const limit = THRESHOLD[at] ?? 1;
      const near = 1 - Math.hypot(x - torch.x, y - torch.y) / reach;
      if (near * 1.7 * torch.strength > limit && survives(at, limit)) {
        target[at] = plate.photo[at] ?? 0;
      }
    }
  }
}
