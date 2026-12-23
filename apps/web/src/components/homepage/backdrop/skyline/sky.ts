import { pack } from "@/components/homepage/dither";
import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";

/** The sky's blue where it meets the town. It fades into the white page above. */
const BLUE = [166, 211, 252] as const;
const STOPS = 2;
/** How many dots higher the blue stands at the sides than behind the words. */
const HIGHER = 34;

/** The daylight sky, which starts at `top` and is at its bluest at `bottom`. */
export function skyByDay(
  columns: number,
  top: number,
  bottom: number,
): (x: number, y: number) => number {
  const light: Field = (x, y) => {
    const side = (x / columns) * 2 - 1;
    return (y - top + HIGHER * side * side) / (bottom - top + HIGHER * 0.5);
  };
  return (x, y) => {
    const level = settle(light, x, y, STOPS);
    if (level === 0) return 0;
    const [r, g, b] = BLUE.map((blue) => Math.round(255 + (blue - 255) * level));
    return pack(r ?? 0, g ?? 0, b ?? 0, 255);
  };
}
