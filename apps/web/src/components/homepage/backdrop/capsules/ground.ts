import { effectNow } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import { ink } from "./palette";
import type { Theme } from "./palette";
import type { Ball } from "./physics";
import type { Box, Layout } from "./scene";
import { blocky, rampOf, rungAt } from "./shade";

/** How clear the shadows stay of the words. */
const CLEAR = 8;
const FADE = 14;
/** The shadow at the machine's foot: how far it goes past the machine's sides, and how deep. */
const APRON = 26;
const DEEP = 27;

const PAGE = ink("ffffff");
const SHADOW = [PAGE, ink("cfcfcf"), ink("9a9a9a")] as const;
/** The part of an ink that hides what is under it. */
const OPAQUE = 255 * 2 ** 24;

const beyond = (at: number, from: number, to: number) => Math.max(from - at, at - to, 0);

/** The greys a shadow fades through into the page. The screen's stripes darken even a dot as white
    as the page, so there the weakest ones let the page through. */
function fading(): Uint32Array {
  const ramp = rampOf(SHADOW);
  return effectNow() === "screen" ? rampOf([PAGE - OPAQUE, ramp[128] ?? 0, SHADOW[2]]) : ramp;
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

/** The shadows on the page behind the capsules: between those deep in the heap, and at the machine's
    foot. A black page shows none. `rest` is the heap before anything moves it. */
export function paintGround(layout: Layout, rest: readonly Ball[], theme: Theme): Uint32Array {
  const { width, height, words, stand } = layout;
  const ground = new Uint32Array(width * height);
  if (theme === "dark") return ground;
  const inks = fading();
  const lay = (shadow: Field, from: number, to: number) => {
    for (let y = from; y < to; y++) {
      for (let x = 0; x < width; x++) {
        const rung = rungAt(blocky(shadow, x, y, 8), x, y, 1);
        if (rung > 0) ground[y * width + x] = inks[rung] ?? 0;
      }
    }
  };
  if (stand) {
    const half = (stand.right - stand.left) / 2;
    const foot: Field = (x, y) => {
      const out = (x - stand.left - half) / (half + APRON);
      return (1 - Math.hypot(out, y / DEEP)) * 1.3 * clearOf(words, x, y);
    };
    lay(foot, 0, Math.min(DEEP, height));
  }
  const edge = edgeOf(rest, width, height);
  const under: Field = (x, y) => {
    const top = edge[Math.min(width - 1, Math.floor(x))] ?? height;
    return (y - top - 8) / (height * 0.72);
  };
  lay(under, Math.max(0, Math.floor(Math.min(...edge))), height);
  return ground;
}
