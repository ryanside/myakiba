import { bayer } from "@/components/homepage/dither";
import { BigLogo, FooterNav, MadeBy } from "./links";
import { Picture } from "./picture";
import type { Compose } from "./picture";
import { shutterShade, wetPavement } from "./shutters-mix";
import { packRgb } from "./stage";
import type { Rgb } from "./stage";
import { LETTER_COLORS, readWordmark } from "./wordmark";

type Steel = {
  /** One slat from its lit lip to the groove under it. */
  readonly slat: readonly Rgb[];
  readonly frame: Rgb;
  readonly paint: Rgb;
  readonly groove: Rgb;
};

const STEEL = {
  light: {
    slat: [
      [255, 255, 255],
      [244, 244, 244],
      [236, 236, 236],
      [226, 226, 226],
      [190, 190, 190],
    ],
    frame: [20, 20, 20],
    paint: [20, 20, 20],
    groove: [70, 70, 70],
  },
  dark: {
    slat: [
      [66, 66, 66],
      [44, 44, 44],
      [38, 38, 38],
      [32, 32, 32],
      [10, 10, 10],
    ],
    frame: [4, 4, 4],
    paint: [246, 246, 246],
    groove: [150, 150, 150],
  },
} as const satisfies Record<"light" | "dark", Steel>;

const FALL_MS = 900;
const FALL_EVERY_MS = 170;
const WAIT_MS = 350;
/** How far the shadow of a shutter falls into its shop, in dots. */
const SHADE = 14;

/** How open a falling shutter is: it speeds up, lands and jumps once. */
function openness(elapsed: number): number {
  if (elapsed <= 0) return 1;
  const gone = elapsed / FALL_MS;
  if (gone < 0.72) return 1 - (gone / 0.72) ** 2;
  if (gone < 1) return 0.05 * Math.sin(((gone - 0.72) / 0.28) * Math.PI);
  return 0;
}

type Shop = {
  readonly from: number;
  readonly to: number;
  readonly ink: Rgb;
  readonly order: number;
};

/** A row of shops whose shutters come down one after another and together spell the wordmark. */
const compose: Compose = (surface, canvas) => {
  const { width, height, pixels, dark, mix } = surface;
  const word = readWordmark(surface, canvas);
  if (!word) return () => false;
  const { mask, cuts } = word;
  const steel = STEEL[dark ? "dark" : "light"];
  const slat = steel.slat.map(packRgb);
  const frame = packRgb(steel.frame);
  const paint = packRgb(steel.paint);
  const groove = packRgb(steel.groove);

  const box = 5;
  const ground = Math.round(height * 0.86);
  const gap = Math.max(3, Math.round(height * 0.022));
  const rail = 6;
  const drop = ground - box - gap;

  const shops: Shop[] = [];
  const add = (from: number, to: number, index: number, order: number) => {
    const ink = LETTER_COLORS.at(index % LETTER_COLORS.length) ?? LETTER_COLORS[0];
    shops.push({ from: Math.round(from), to: Math.round(to), ink, order });
  };
  for (let i = 0; i < cuts.length - 1; i++) add(cuts[i] ?? 0, cuts[i + 1] ?? 0, i, i);
  const wide = ((cuts.at(-1) ?? 0) - (cuts[0] ?? 0)) / LETTER_COLORS.length;
  for (let i = 1; (cuts[0] ?? 0) - wide * (i - 1) > 0; i++) {
    add((cuts[0] ?? 0) - wide * i, (cuts[0] ?? 0) - wide * (i - 1), -i, i - 0.5);
    add((cuts.at(-1) ?? 0) + wide * (i - 1), (cuts.at(-1) ?? 0) + wide * i, i - 1, 6.5 - i);
  }
  const lifts = shops.map(() => 0);
  const opens = shops.map(() => -1);
  const pavement = mix ? wetPavement(surface, ground, shops) : null;

  const curtain = (x: number, y: number): number => {
    const row = y - box;
    const ridge = row % slat.length;
    if (mask[y * width + x] === 1) return ridge === slat.length - 1 ? groove : paint;
    return slat[ridge] ?? 0;
  };

  const drawShop = ({ from, to, ink }: Shop, open: number) => {
    const color = packRgb(ink);
    const [r, g, b] = ink;
    const shade = packRgb([Math.round(r * 0.6), Math.round(g * 0.6), Math.round(b * 0.6)]);
    const lip = Math.round(box + drop * (1 - open));
    const rolled = box + drop - lip;
    const shadow = Math.min(1, open * 3);
    const shaded = shutterShade(ink);
    for (let x = Math.max(0, from); x < Math.min(width, to); x++) {
      const post = x === from || x === to - 1;
      for (let y = 0; y < ground; y++) {
        const at = y * width + x;
        if (y < box || post) pixels[at] = frame;
        else if (y >= lip && mix) pixels[at] = shaded(y - lip, shadow * SHADE);
        else if (y >= lip) pixels[at] = shadow - (y - lip) / SHADE > bayer(x, y) ? shade : color;
        else if (y >= lip - rail) pixels[at] = y === lip - rail ? (slat[0] ?? 0) : frame;
        else pixels[at] = curtain(x, y + rolled);
      }
      if (mix) continue;
      for (let y = ground; y < height; y++) {
        const far = (y - ground) / (height - ground);
        const glow = (0.72 + open * 0.5) * (1 - far) ** 1.3;
        pixels[y * width + x] = !post && glow > bayer(x, y) ? color : 0;
      }
    }
  };

  return ({ now, age, still, pointer }) => {
    let moving = false;
    for (const [i, shop] of shops.entries()) {
      const fall = still ? 0 : openness(age - WAIT_MS - shop.order * FALL_EVERY_MS);
      const over =
        pointer &&
        pointer.y > 0 &&
        pointer.y < height &&
        pointer.x >= shop.from &&
        pointer.x < shop.to;
      const before = lifts[i] ?? 0;
      const aim = over ? 0.62 : 0;
      const lift = before + (aim - before) * (aim > before ? 0.14 : 0.2);
      lifts[i] = Math.abs(aim - lift) < 0.004 ? aim : lift;
      moving ||= fall > 0 || lifts[i] !== before || age < WAIT_MS + 3000;
      const open = Math.max(fall, lifts[i] ?? 0);
      if (!mix || open !== opens[i]) drawShop(shop, open);
      opens[i] = open;
    }
    pavement?.(still ? 0 : now / 1000, (i) => opens[i] ?? 0);
    return moving || mix;
  };
};

export function ShuttersFooter() {
  return (
    <footer className="relative isolate overflow-hidden bg-background">
      <div className="home-frame flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1.5 py-6 sm:px-0">
        <MadeBy />
        <FooterNav />
      </div>
      <div className="relative">
        <Picture compose={compose} className="inset-0 -z-10 size-full" />
        <div className="home-frame py-[clamp(9rem,4vw+8.5rem,16rem)]">
          <BigLogo logoClassName="opacity-0" />
        </div>
      </div>
    </footer>
  );
}
