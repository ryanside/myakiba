import { pack } from "@/components/homepage/dither";

/** The sky from its highest edge down, each tone from this share of its height on. */
const TONES = [
  { from: 0.1, color: pack(230, 243, 255, 255) },
  { from: 0.38, color: pack(206, 230, 253, 255) },
  { from: 0.68, color: pack(174, 214, 251, 255) },
] as const;

/** The top row of each tone at every column. Each edge is one long, shallow curve. */
export function skyEdges(columns: number, top: number, bottom: number) {
  return TONES.map(({ from, color }) => ({
    color,
    edge: Int16Array.from({ length: columns }, (_, x) => {
      const side = (x / columns) * 2 - 1;
      return Math.round(top + (bottom - top) * from + 5 * (1 - side * side));
    }),
  }));
}
