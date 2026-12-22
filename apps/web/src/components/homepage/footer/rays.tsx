import { bayer } from "@/components/homepage/dither";
import { BigLogo, FooterNav, MadeBy } from "./links";
import { Picture } from "./picture";
import type { Compose } from "./picture";
import { packRgb } from "./stage";
import type { Moment, Spot } from "./stage";
import { LETTER_COLORS, readWordmark } from "./wordmark";

/** One crossing of the page by the light, there and back. */
const DAY_MS = 26_000;

/** The light hangs over the wordmark, and each letter throws its own colour down the page. */
const compose: Compose = (surface, canvas) => {
  const { width, height, pixels, dark } = surface;
  const word = readWordmark(surface, canvas);
  if (!word) return () => false;
  const { mask, cuts } = word;
  const inks = LETTER_COLORS.map(packRgb);
  const letters = Uint8Array.from({ length: width }, (_, x) =>
    Math.max(
      0,
      Math.min(
        inks.length - 1,
        cuts.findLastIndex((cut) => cut <= x),
      ),
    ),
  );
  const foot = Math.min(height, Math.ceil(word.bottom));
  const tall = word.bottom - word.top;
  const body = dark ? packRgb([255, 255, 255]) : packRgb([0, 0, 0]);
  /** For every dot along the letters' feet: the letter its ray met last. */
  const met = new Int8Array(width);
  let light: Spot | null = null;

  /** How far up the ray from a dot to the light meets a letter, or -1. */
  const meet = (x: number, y: number, lamp: Spot): number => {
    const lean = (lamp.x - x) / (y - lamp.y);
    for (let up = 0; up <= y; up++) {
      const at = Math.round(x + lean * up);
      if (at < 0 || at >= width) return -1;
      if (mask[(y - up) * width + at] === 1) return up;
    }
    return -1;
  };

  const target = ({ now, still, pointer }: Moment): Spot => {
    const high = -tall * 1.6;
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
    pixels.fill(0);
    for (let y = Math.max(0, Math.floor(word.top)); y < foot; y++) {
      const lean = y - light.y;
      for (let x = 0; x < width; x++) {
        const up = meet(x, y, light);
        if (up < 0) continue;
        const from = Math.round(x + ((light.x - x) * up) / lean);
        pixels[y * width + x] = up === 0 ? body : (inks[letters[from] ?? 0] ?? 0);
      }
    }
    const line = foot - 1;
    for (let x = 0; x < width; x++) {
      const up = meet(x, line, light);
      met[x] =
        up < 0 ? -1 : (letters[Math.round(x + ((light.x - x) * up) / (line - light.y))] ?? 0);
    }
    for (let y = foot; y < height; y++) {
      const share = (y - line) / (y - light.y);
      const strength = 2 * (1 - (y - line) / (height - line));
      for (let x = 0; x < width; x++) {
        const at = Math.round(x + (light.x - x) * share);
        const letter = met[at] ?? -1;
        if (letter >= 0 && strength > bayer(x, y)) pixels[y * width + x] = inks[letter] ?? 0;
      }
    }
    return true;
  };
};

export function RaysFooter() {
  return (
    <footer className="relative isolate overflow-hidden bg-background">
      <Picture compose={compose} className="inset-0 -z-10 size-full" />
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
