import { pack } from "@/components/homepage/dither";

/** Walls keep few enough tones to look drawn. Light in the air and on the road needs more, or it bands. */
export const WALL_TONES = 28;
export const LIGHT_TONES = 96;
const VEILS = 20;

/** One pixel in a number of even tones. Greys lose the tint a photo leaves in them. */
export function tone(r: number, g: number, b: number, veil: number, tones: number): number {
  const luma = r * 0.299 + g * 0.587 + b * 0.114;
  const alpha = Math.round(Math.round(veil * VEILS) * (255 / VEILS));
  if (luma < 0.5 || alpha === 0) return pack(0, 0, 0, alpha);
  const tint = Math.min(1, (Math.max(r, g, b) - Math.min(r, g, b)) / 16);
  const gain = (Math.round((luma / 255) * tones) * 255) / tones / luma;
  const channel = (value: number) =>
    Math.min(255, Math.max(0, Math.round((luma + (value - luma) * tint) * gain)));
  return pack(channel(r), channel(g), channel(b), alpha);
}
