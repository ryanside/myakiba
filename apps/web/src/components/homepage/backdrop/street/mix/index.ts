import type { Street } from "../layout";
import type { Night } from "../paint";
import { SIGNS, WINDOW_LIGHT } from "../plate";
import { layRoad } from "./crossing";
import { paintDay } from "./day";
import { stepped } from "./fade";
import { createNight } from "./night";

const WINDOWS = new Set([WINDOW_LIGHT]);

type Drawn = { readonly night: Night; readonly day: () => void };

/** The street in the mix of materials: flat walls, rings of light, and neon as solid bands in the road. */
export function drawMix(laid: Street, target: Uint32Array): Drawn {
  const street = layRoad(laid, { tar: 74, kerb: 150, bar: 205 });
  const fade = stepped(street, laid.quiet);
  const night = createNight(
    street,
    fade.map((share) => 0.14 + 0.86 * share),
    WINDOWS,
  );
  return { night, day: () => paintDay(street, fade, SIGNS, WINDOWS, target) };
}
