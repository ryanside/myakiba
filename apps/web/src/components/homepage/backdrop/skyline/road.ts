import { pack } from "@/components/homepage/dither";
import { crossingOn } from "./crossing";
import type { Theme } from "./plate";
import type { Rgb, Scene } from "./scene";

type Look = { readonly tar: Rgb; readonly bar: Rgb; readonly kerb: Rgb };

const LOOKS = {
  dark: { tar: [9, 9, 10], bar: [92, 92, 96], kerb: [43, 43, 44] },
  light: { tar: [31, 32, 36], bar: [246, 246, 248], kerb: [198, 198, 202] },
} as const satisfies Record<Theme, Look>;
const KERB_ROWS = 2;

/** The road below the kerb: black tar with the crossing's bars painted on it. */
export function paintRoad(target: Uint32Array, { columns, rows, kerb }: Scene, theme: Theme) {
  const { tar, bar, kerb: edge }: Look = LOOKS[theme];
  const inks = [pack(...tar, 255), pack(...bar, 255)] as const;
  const bars = crossingOn(columns, Math.max(0, rows - kerb));
  for (const [at, painted] of bars.entries()) target[kerb * columns + at] = inks[painted ? 1 : 0];
  target.fill(pack(...edge, 255), kerb * columns, (kerb + KERB_ROWS) * columns);
}
