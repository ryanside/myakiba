import { pack } from "@/components/homepage/dither";
import { blockAt, middleOf, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { useVariant } from "@/components/homepage/variants";
import { BigLogo, FooterNav, MadeBy } from "./footer/links";
import { Picture } from "./footer/picture";
import type { Compose } from "./footer/picture";
import { hangLight } from "./footer/rays-light";
import { packRgb } from "./footer/stage";
import type { Spot } from "./footer/stage";
import { LETTER_COLORS, readWordmark } from "./footer/wordmark";
import type { Wordmark } from "./footer/wordmark";

/** How much less the rays fade the way across than the way down, so the fade lies flat. */
const FLAT = 0.42;

/** How strong the rays still are in the page's bottom corners, so they run off its end. */
const END = 0.14;

/** The page's own black and white, one channel of it. */
const PAGE = { light: 255, dark: 10 } as const;

type Run = { readonly y: number; readonly from: number; readonly to: number };

/** The two ends of every row of each letter. A letter is one piece, so its shadow is too. */
function outlines({ mask, cuts }: Wordmark, width: number): readonly (readonly Run[])[] {
  const rows = mask.length / width;
  return LETTER_COLORS.map((_, i) => {
    const start = Math.max(0, Math.round(cuts[i] ?? 0));
    const end = Math.min(width, Math.round(cuts[i + 1] ?? 0));
    const runs: Run[] = [];
    for (let y = 0; y < rows; y++) {
      const row = mask.subarray(y * width + start, y * width + end);
      const from = row.indexOf(1);
      if (from !== -1) runs.push({ y, from: start + from, to: start + row.lastIndexOf(1) + 1 });
    }
    return runs;
  });
}

/** How far a letter's ray leans from upright on its two sides. */
type Ray = { readonly letter: number; readonly from: number; readonly to: number };

/** The letters' rays, the one that lies over the others first: it was met last by the light. */
function raysFrom(light: Spot, letterRuns: readonly (readonly Run[])[], under: number): Ray[] {
  const rays = letterRuns.map((runs, letter) => {
    let from = Infinity;
    let to = -Infinity;
    for (const run of runs) {
      const left = run.y + (run.from < light.x ? 0 : 1) - light.y;
      const right = run.y + (run.to > light.x ? 0 : 1) - light.y;
      from = Math.min(from, (run.from - light.x) / left);
      to = Math.max(to, (run.to - light.x) / right);
    }
    return { letter, from, to };
  });
  return [...rays.slice(under + 1).toReversed(), ...rays.slice(0, under + 1)];
}

/** The light hangs over the wordmark, and each letter throws its own colour down the page. */
const compose: Compose = (surface, canvas) => {
  const { width, height, pixels, dark } = surface;
  const word = readWordmark(surface, canvas);
  if (!word) return () => false;
  const { mask, cuts } = word;
  const letterAt = (x: number) =>
    Math.max(
      0,
      Math.min(
        LETTER_COLORS.length - 1,
        cuts.findLastIndex((cut) => cut <= x),
      ),
    );
  const letters = Uint8Array.from({ length: width }, (_, x) => letterAt(x));
  const inks = LETTER_COLORS.map(packRgb);
  const top = Math.max(0, Math.floor(word.top));
  const foot = Math.min(height, Math.ceil(word.bottom));
  const body = packRgb(dark ? [255, 255, 255] : [0, 0, 0]);
  const hang = hangLight(width, height, word.bottom - word.top);
  const letterRuns = outlines(word, width);

  const page = dark ? PAGE.dark : PAGE.light;
  const weak = new Map<number, number>();
  /** A letter's colour as its ray fades into the page. */
  const weaker = (letter: number, level: number): number => {
    const key = letter + level / 2;
    const known = weak.get(key);
    if (known !== undefined) return known;
    const [r, g, b] = LETTER_COLORS[letter] ?? LETTER_COLORS[0];
    const fade = (ink: number) => Math.round(page + (ink - page) * level);
    const made = pack(fade(r), fade(g), fade(b), 255);
    weak.set(key, made);
    return made;
  };

  /** How far up the ray from a dot to the light meets a letter, or -1. */
  const meet = (x: number, y: number, light: Spot): number => {
    const lean = (light.x - x) / (y - light.y);
    for (let up = 0; up <= y - top; up++) {
      const at = Math.round(x + lean * up);
      if (at < 0 || at >= width) return -1;
      if (mask[(y - up) * width + at] === 1) return up;
    }
    return -1;
  };

  return (moment) => {
    const light = hang(moment);
    pixels.fill(0);
    for (let y = top; y < foot; y++) {
      const lean = y - light.y;
      for (let x = 0; x < width; x++) {
        const up = meet(x, y, light);
        if (up < 0) continue;
        const from = Math.round(x + ((light.x - x) * up) / lean);
        pixels[y * width + x] = up === 0 ? body : (inks[letters[from] ?? 0] ?? 0);
      }
    }
    const rays = raysFrom(light, letterRuns, letterAt(light.x));
    const near = foot + (height - foot) * 0.12 - light.y;
    const corner = Math.hypot(Math.max(light.x, width - light.x) * FLAT, height - light.y);
    const far = near + (corner - near) / (1 - END);
    const strength: Field = (x, y) =>
      1 - (Math.hypot((x - light.x) * FLAT, y + 0.5 - light.y) - near) / (far - near);
    for (let y = foot; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const block = blockAt(strength, x, y);
        const lean =
          (middleOf(x, block) + 0.5 - light.x) /
          (Math.max(foot, middleOf(y, block)) + 0.5 - light.y);
        const ray = rays.find(({ from, to }) => lean >= from && lean < to);
        if (!ray) continue;
        const level = settle(strength, x, y);
        if (level > 0) pixels[y * width + x] = weaker(ray.letter, level);
      }
    }
    return true;
  };
};

export function HomeFooter() {
  const effect = useVariant("effect");
  return (
    <footer className="relative isolate overflow-hidden bg-background">
      <Picture key={effect} compose={compose} className="inset-0 -z-10 size-full" />
      <div className="home-frame px-1.5 sm:px-0">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 pt-6">
          <MadeBy />
          <FooterNav />
        </div>
        <BigLogo className="mt-16 md:mt-24" />
        <div className="h-[clamp(24rem,30vw,38rem)]" />
      </div>
    </footer>
  );
}
