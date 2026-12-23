import { blockAt, effectNow, middleOf } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import { PLASTICS, ink } from "./palette";
import type { Ink, Plastic, Theme } from "./palette";
import type { Ball } from "./physics";
import type { Box, Layout } from "./scene";
import { blocky, rampOf, rungAt } from "./shade";

/** How far a capsule's colour carries, and how deep into the heap it is still seen. */
export const CARRY = 20;
const SINKS = 34;
/** How far above the heap a capsule that flies up or comes down loses its glow. */
const RISES = 26;
/** How clear all light stays of the words. */
const CLEAR = 8;
const FADE = 14;
/** The light at the machine's foot: how far it goes past the machine's sides, and how deep. */
const APRON = 26;
const DEEP = 27;

/** The side of the grid that every effect repeats over, in dots, and how finely light is told. */
const CELL = 8;
const LEVELS = 256;
/** The part of an ink that hides what is under it. */
const OPAQUE = 255 * 2 ** 24;
/** A white capsule has no colour to give. */
const COLOURLESS = PLASTICS[6];
const COLOURS: readonly Plastic[] = PLASTICS;

const PAPER = {
  light: { page: ink("ffffff"), floor: [ink("ffffff"), ink("cfcfcf"), ink("9a9a9a")], shade: 0.5 },
  dark: { page: ink("0b0b0b"), floor: [ink("0b0b0b"), ink("343434"), ink("7a7a7a")], shade: 0 },
} as const satisfies Record<
  Theme,
  { readonly page: Ink; readonly floor: readonly Ink[]; readonly shade: number }
>;

const beyond = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0);

/** The colours a light fades through into the page. The screen's stripes darken even a dot as white
    as the page, so there the weakest ones let the page through. */
function fading(theme: Theme, tones: readonly Ink[]): Uint32Array {
  const ramp = rampOf(tones);
  if (theme === "dark" || effectNow() !== "screen") return ramp;
  return rampOf([ink("ffffff") - OPAQUE, ramp[128] ?? 0, tones.at(-1) ?? 0]);
}

/** 0 at the words, 1 where they are far enough away. */
function clearOf(words: readonly Box[], x: number, y: number): number {
  const away = words.reduce(
    (least, { left, top, right, bottom }) =>
      Math.min(least, Math.hypot(beyond(x, left, right), beyond(y, top, bottom))),
    Infinity,
  );
  return Math.min(1, Math.max(0, (away - CLEAR) / FADE));
}

/** The heap's upper edge in every column, evened out over the capsules beside it. */
function edgeOf(balls: readonly Ball[], width: number, height: number): readonly number[] {
  const tops = Array.from({ length: width }, () => height);
  for (const { x, y, radius } of balls) {
    for (let at = Math.max(0, Math.ceil(x - radius)); at < Math.min(width, x + radius); at++) {
      tops[at] = Math.min(tops[at] ?? height, y - Math.sqrt(radius ** 2 - (at - x) ** 2));
    }
  }
  return tops.map((_, at) => {
    const near = tops.slice(Math.max(0, at - 12), at + 13);
    return near.reduce((sum, top) => sum + top, 0) / near.length;
  });
}

/** A ground that is ready for its capsules. */
export type Ground = {
  /** Lays the ground with the glow of the capsules where they are now. */
  readonly paint: (page: Uint32Array, balls: readonly Ball[]) => void;
};

/** What the page shows behind the capsules: the glow of those on top, a shadow between those
    under them, and the light at the machine's foot. `rest` is the heap before anything moves it. */
export function makeGround(layout: Layout, rest: readonly Ball[], theme: Theme): Ground {
  const { width, height, words, stand } = layout;
  const { page: paper, floor, shade } = PAPER[theme];
  const edge = edgeOf(rest, width, height);
  const depthAt = (x: number, y: number) =>
    y - (edge[Math.min(width - 1, Math.floor(x))] ?? height);

  const still = new Uint32Array(width * height);
  const under: Field = (x, y) => (shade * (depthAt(x, y) - 8)) / (height * 0.36);
  const foot: Field = (x, y) => {
    if (!stand) return 0;
    const half = (stand.right - stand.left) / 2;
    const out = (x - stand.left - half) / (half + APRON);
    return (1 - Math.hypot(out, y / DEEP)) * 1.3 * clearOf(words, x, y);
  };
  const floorInks = fading(theme, floor);
  const lay = (light: Field, from: number, to: number) => {
    for (let y = from; y < to; y++) {
      for (let x = 0; x < width; x++) {
        const rung = rungAt(blocky(light, x, y, 8), x, y, 1);
        if (rung > 0) still[y * width + x] = floorInks[rung] ?? 0;
      }
    }
  };
  if (stand) lay(foot, 0, Math.min(DEEP, height));
  if (shade > 0) lay(under, Math.floor(Math.min(...edge)), height);

  /** How much of a glow is seen at each dot: none deep in the heap, far above it or at the words. */
  const open = Float32Array.from({ length: width * height }, (_, at) => {
    const x = at % width;
    const y = Math.floor(at / width);
    const depth = depthAt(x, y);
    const seen = Math.min(1, 1.3 - depth / SINKS, 2 + depth / RISES);
    return seen > 0 ? seen * clearOf(words, x, y) : 0;
  });
  // The effect's drawing of every light, on each dot of the grid it repeats over.
  const rungs = Uint8Array.from({ length: LEVELS * CELL * CELL }, (_, at) => {
    const column = at % CELL;
    const row = Math.floor(at / CELL) % CELL;
    return rungAt(Math.floor(at / CELL / CELL) / (LEVELS - 1), column, row, 1);
  });
  const inks = COLOURS.map(({ tones: [deep, shaded, , light] }) =>
    fading(theme, theme === "dark" ? [paper, deep, shaded] : [paper, light]),
  );
  const glow = new Float32Array(width * height);
  const whose = new Uint8Array(width * height);

  /** Adds a capsule's glow, which gives way to a stronger one. */
  const shine = ({ x: middleX, y: middleY, radius, look }: Ball) => {
    const owner = COLOURS.indexOf(look.plastic);
    const reach = radius + CARRY;
    const left = Math.max(0, Math.floor(middleX - reach));
    const right = Math.min(width, Math.ceil(middleX + reach));
    const bottom = Math.min(height, Math.ceil(middleY + reach));
    for (let y = Math.max(0, Math.floor(middleY - reach)); y < bottom; y++) {
      const down = (y + 0.5 - middleY) ** 2;
      for (let x = left; x < right; x++) {
        const at = y * width + x;
        const seen = open[at] ?? 0;
        if (seen === 0) continue;
        const gap = Math.max(0, Math.sqrt((x + 0.5 - middleX) ** 2 + down) - radius);
        const light = (1 - gap / CARRY) * seen;
        if (light <= (glow[at] ?? 0)) continue;
        glow[at] = light;
        whose[at] = owner;
      }
    }
  };

  const glowAt: Field = (x, y) =>
    glow[Math.min(height - 1, Math.floor(y)) * width + Math.min(width - 1, Math.floor(x))] ?? 0;

  return {
    paint(page, balls) {
      page.set(still);
      glow.fill(0);
      for (const ball of balls) if (ball.look.plastic !== COLOURLESS) shine(ball);
      for (let top = 0; top < height; top += CELL) {
        for (let left = 0; left < width; left += CELL) {
          const block = blockAt(glowAt, left, top);
          for (let y = top; y < Math.min(height, top + CELL); y++) {
            const row = Math.min(height - 1, Math.floor(middleOf(y, block))) * width;
            for (let x = left; x < Math.min(width, left + CELL); x++) {
              const from = row + Math.min(width - 1, Math.floor(middleOf(x, block)));
              const light = glow[from] ?? 0;
              if (light === 0) continue;
              const level = Math.round(light * (LEVELS - 1));
              const rung = rungs[(level * CELL + (y % CELL)) * CELL + (x % CELL)] ?? 0;
              if (rung > 0) page[y * width + x] = inks[whose[from] ?? 0]?.[rung] ?? 0;
            }
          }
        }
      }
    },
  };
}
