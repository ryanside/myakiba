import type { Moment, Spot } from "./stage";

/** One crossing of the page by the light, there and back. */
const DAY_MS = 26_000;

/** The light over the wordmark. It crosses the page by itself, and goes to the pointer. */
export function hangLight(width: number, height: number, tall: number): (moment: Moment) => Spot {
  const high = -tall * 1.6;
  let light: Spot | null = null;

  const target = ({ now, still, pointer }: Moment): Spot => {
    if (pointer) {
      const lift = Math.max(0, Math.min(1, 1 - pointer.y / height));
      return { x: pointer.x, y: high * (0.55 + lift * 0.45) };
    }
    const at = still ? 0.62 : 0.5 + 0.34 * Math.sin((now / DAY_MS) * Math.PI * 2);
    return { x: width * at, y: high };
  };

  return (moment) => {
    const aim = target(moment);
    light = light
      ? { x: light.x + (aim.x - light.x) * 0.09, y: light.y + (aim.y - light.y) * 0.09 }
      : aim;
    return light;
  };
}
