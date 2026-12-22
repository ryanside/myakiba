import type { Street } from "../layout";
import type { Night } from "../paint";
import { SIGNS, WINDOW_LIGHT } from "../plate";
import { layRoad } from "./crossing";
import { paintDay } from "./day";
import { stepped } from "./fade";
import { createNight } from "./night";
import { buildingsIn } from "./plate";

const WARNING_LAMPS = 18;
/** They shine, but light nothing around them. */
const DIM = new Set([WINDOW_LIGHT, WARNING_LAMPS]);

type Drawn = { readonly night: Night; readonly day: () => void };

/** The street in the mix of materials: flat walls, rings of light, and neon as solid bands in the road. */
export function drawMix(laid: Street, target: Uint32Array): Drawn {
  const street = layRoad(laid, { tar: 74, kerb: 150, bar: 205 });
  const fade = stepped(street, laid.quiet, buildingsIn(laid), laid.words.half);
  const night = createNight(
    street,
    fade.map((share) => 0.14 + 0.86 * share),
    DIM,
  );
  return { night, day: () => paintDay(street, fade, SIGNS, DIM, target) };
}
