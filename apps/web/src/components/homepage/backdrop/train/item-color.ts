import { sheet } from "./pixels";

const SIDE = 16;
const cache = new Map<string, Promise<string>>();
const PLAIN = "#ffd400";

function toHsl(r: number, g: number, b: number): readonly [h: number, s: number, l: number] {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const spread = max - min;
  const l = (max + min) / 2;
  if (spread === 0) return [0, 0, l];
  const s = spread / (1 - Math.abs(2 * l - 1));
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  if (max === rr) return [(((gg - bb) / spread + 6) % 6) * 60, s, l];
  if (max === gg) return [((bb - rr) / spread + 2) * 60, s, l];
  return [((rr - gg) / spread + 4) * 60, s, l];
}

/** The hue that fills most of the picture, at the strength of a lamp. */
function strongestColor(data: Uint8ClampedArray): string {
  const hues = Array.from({ length: 18 }, () => ({ weight: 0, hue: 0 }));
  for (let i = 0; i < data.length; i += 4) {
    const [h, s, l] = toHsl(data[i] ?? 0, data[i + 1] ?? 0, data[i + 2] ?? 0);
    const chroma = s * (1 - Math.abs(2 * l - 1)) * ((data[i + 3] ?? 0) / 255);
    const bin = hues[Math.floor(h / 20) % 18];
    if (!bin || chroma < 0.18) continue;
    bin.weight += chroma;
    bin.hue += h * chroma;
  }
  const best = hues.reduce((a, b) => (b.weight > a.weight ? b : a));
  if (best.weight < 1.5) return PLAIN;
  return `hsl(${Math.round(best.hue / best.weight)} 92% 58%)`;
}

async function readColor(src: string): Promise<string> {
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
    const pen = sheet(SIDE, SIDE);
    pen.drawImage(image, 0, 0, SIDE, SIDE);
    return strongestColor(pen.getImageData(0, 0, SIDE, SIDE).data);
  } catch {
    return PLAIN;
  }
}

/** The colour an item is known by. Each picture is read once. */
export function itemColor(src: string): Promise<string> {
  const known = cache.get(src);
  if (known) return known;
  const color = readColor(src);
  cache.set(src, color);
  return color;
}
