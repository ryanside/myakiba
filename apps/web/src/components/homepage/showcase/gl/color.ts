/** Red, green and blue from 0 to 1. Colours go to the screen as they are written: nothing here is lit by
    a real lamp. */
export type Color = readonly [red: number, green: number, blue: number];

export function ink(hex: string): Color {
  const all = Number.parseInt(hex.slice(1), 16);
  return [Math.floor(all / 65_536) / 255, (Math.floor(all / 256) % 256) / 255, (all % 256) / 255];
}

export const written = (color: Color): string =>
  `#${color
    .map((part) =>
      Math.round(Math.min(1, Math.max(0, part)) * 255)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;

export const mixed = (a: Color, b: Color, share: number): Color => [
  a[0] + (b[0] - a[0]) * share,
  a[1] + (b[1] - a[1]) * share,
  a[2] + (b[2] - a[2]) * share,
];

/** The darker step of a colour: deeper and a little richer, never grey. */
export function shadeOf(color: Color, depth = 0.74): Color {
  const most = Math.max(...color);
  const least = Math.min(...color);
  const light = (most + least) / 2;
  const range = most - least;
  const richness = range === 0 ? 0 : range / (light <= 0.5 ? most + least : 2 - most - least);
  const deep = light * depth;
  const rich = Math.min(1, richness * 1.04);
  const top = deep <= 0.5 ? deep * (1 + rich) : deep + rich - deep * rich;
  const bottom = 2 * deep - top;
  /** Each part keeps its place between the least and the most, which is what keeps the hue. */
  const part = (at: number) =>
    range === 0 ? deep : bottom + ((top - bottom) * (at - least)) / range;
  const shade: Color = [part(color[0]), part(color[1]), part(color[2])];
  return richness < 0.08 ? mixed(shade, [0.62 * light, 0.64 * light, 0.86 * light], 0.45) : shade;
}
