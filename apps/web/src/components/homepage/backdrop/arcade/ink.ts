import type { Rgb } from "./light";

const HUES = 12;

function hueOf([r, g, b]: Rgb, most: number, chroma: number): number {
  if (most === r) return ((g - b) / chroma + 6) % 6;
  return most === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4;
}

export const blend = (from: Rgb, to: Rgb, share: number): Rgb => [
  from[0] + (to[0] - from[0]) * share,
  from[1] + (to[1] - from[1]) * share,
  from[2] + (to[2] - from[2]) * share,
];

/** A colour as a lamp of it shines: as bright as it goes, and with most of its grey gone. */
export function glowing([r, g, b]: Rgb): Rgb {
  const grey = Math.min(r, g, b) * 0.7;
  const lift = 255 / Math.max(r - grey, g - grey, b - grey, 1);
  return [(r - grey) * lift, (g - grey) * lift, (b - grey) * lift];
}

/** The one colour that a picture shows most of, as light. Its whites, greys and blacks don't count. */
export function mainInk(data: Uint8ClampedArray): Rgb | undefined {
  const found = Array.from({ length: HUES }, () => ({ weight: 0, r: 0, g: 0, b: 0 }));
  for (let at = 0; at < data.length; at += 4) {
    const [r = 0, g = 0, b = 0] = data.subarray(at, at + 3);
    const most = Math.max(r, g, b);
    const chroma = most - Math.min(r, g, b);
    if (chroma < 40) continue;
    const bin = found[Math.floor((hueOf([r, g, b], most, chroma) / 6) * HUES) % HUES];
    if (!bin) continue;
    bin.weight += chroma;
    bin.r += r * chroma;
    bin.g += g * chroma;
    bin.b += b * chroma;
  }
  const { weight, r, g, b } = found.reduce((a, c) => (c.weight > a.weight ? c : a));
  return weight > 0 ? glowing([r / weight, g / weight, b / weight]) : undefined;
}
