import { hex } from "../crossing/sprite";
import { box, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { ceilingAt } from "./layout";
import type { Hall } from "./layout";
import type { Lit } from "./light";
import { CRANES, FIGHTING, HIGH_SCORE, MEDALS, MUSIC_GAMES, RACING } from "./lettering";
import { PALETTE, mix } from "./palette";

type Sign = {
  readonly text: readonly string[];
  readonly color: string;
  readonly pad: number;
  /** The size things have where it hangs. */
  readonly scale: number;
};

/** On each side of the app window, from the nearest sign on. */
const LEFT: readonly Sign[] = [
  { text: HIGH_SCORE, color: "#e8203a", pad: 5, scale: 0.5 },
  { text: FIGHTING, color: "#e8701a", pad: 4, scale: 0.38 },
  { text: MEDALS, color: "#12935a", pad: 3, scale: 0.29 },
];
const RIGHT: readonly Sign[] = [
  { text: MUSIC_GAMES, color: "#1f7be0", pad: 5, scale: 0.5 },
  { text: CRANES, color: "#d9377e", pad: 4, scale: 0.38 },
  { text: RACING, color: "#e8701a", pad: 3, scale: 0.29 },
];

/** Where the signs hang beside the window, as shares of the room there, for one, two and three. */
const PLACES = [
  { from: 38, at: [0.5] },
  { from: 84, at: [0.64, 0.2] },
  { from: 126, at: [0.7, 0.39, 0.16] },
] as const;

type Hung = Sign & {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

function hang(hall: Hall): readonly Hung[] {
  const { window, width } = hall;
  const place = (signs: readonly Sign[], room: number, spot: (out: number) => number) => {
    const places = PLACES.findLast(({ from }) => room >= from)?.at ?? [];
    return places.flatMap((share, i): readonly Hung[] => {
      const sign = signs[i];
      if (!sign) return [];
      const wide = (sign.text[0]?.length ?? 0) + sign.pad * 2;
      const tall = sign.text.length + sign.pad * 2;
      const x = Math.round(spot(room * share) - wide / 2);
      const y = Math.round(ceilingAt(hall, sign.scale));
      return [{ ...sign, x, y, width: wide, height: tall }];
    });
  };
  return [
    ...place(LEFT, window.left, (out) => window.left - out),
    ...place(RIGHT, width - window.right, (out) => window.right + out),
  ];
}

/** What each sign leaves on the ceiling panels it hangs from. */
export const signLights = (hall: Hall): readonly Lit[] =>
  hang(hall).map(({ x, y, width, color }) => {
    const ink = hex(color);
    const [across, down] = [width * 1.5, width * 0.62];
    return {
      light: (dotX, dotY) =>
        1.2 - Math.hypot((dotX - x - width / 2) / across, (dotY - y) / down) * 1.2,
      ink: () => ink,
      cover: 0.4,
      stops: 2,
    };
  });

function drawSign(pen: Pen, { text, color, pad, scale, x, y: top, width, height }: Hung) {
  const drop = Math.round(scale * 20);
  const y = top + drop;
  for (const rod of [x + pad, x + width - pad - 2]) box(pen, PALETTE.rod, rod, top, 2, drop);
  box(pen, PALETTE.ink, x, y + 1, width, height - 2);
  box(pen, PALETTE.ink, x + 1, y, width - 2, height);
  box(pen, color, x + 1, y + 1, width - 2, height - 2);
  box(pen, mix(color, "#ffffff", 0.4), x + 1, y + 1, width - 2, 1);
  box(pen, mix(color, "#000000", 0.28), x + 1, y + height - 2, width - 2, 1);
  stamp(pen, text, { "#": "#ffffff" }, x + pad, y + pad);
}

/** The lit signs that hang down the hall on both sides of the app window. */
export function drawSigns(pen: Pen, hall: Hall) {
  for (const sign of hang(hall).toReversed()) drawSign(pen, sign);
}
