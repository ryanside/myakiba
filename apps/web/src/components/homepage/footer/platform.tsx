import { bayer } from "@/components/homepage/dither";
import { FooterNav, HomeLogo, MadeBy } from "./links";
import { Picture } from "./picture";
import type { Compose } from "./picture";
import { packRgb } from "./stage";
import type { Rgb, Spot } from "./stage";

/** The yellow of a platform's raised paving, from a stud's shadow to its lit edge. */
const YELLOW = {
  light: [
    [150, 88, 0],
    [226, 150, 0],
    [255, 200, 10],
    [255, 214, 40],
    [255, 240, 150],
  ],
  dark: [
    [10, 8, 2],
    [58, 38, 0],
    [150, 98, 0],
    [246, 176, 0],
    [255, 232, 120],
  ],
} as const satisfies Record<"light" | "dark", readonly Rgb[]>;

/** What the train throws on the plain floor behind the paving: shade by day, light by night. */
const FLOOR = { light: [216, 216, 216], dark: [74, 66, 44] } as const satisfies Record<
  "light" | "dark",
  Rgb
>;

/** How far above the picture the floor meets the eye's level, in picture heights. */
const EYE = 1.15;
/** Where the yellow paving starts, in picture heights. */
const EDGE = 0.3;
/** How far the train's light runs on over the plain floor, in picture heights. */
const FADE = 0.12;
const TILE_PX = { least: 240, share: 0.4, most: 400 } as const;
const STUDS = 5;
const BARS = 4;

/** A train comes in, stands, leaves, and the platform waits for the next one. */
const ARRIVE_MS = 3400;
const STAND_MS = 11_000;
const LEAVE_MS = 3600;
const EMPTY_MS = 1600;
const ROUND_MS = ARRIVE_MS + STAND_MS + LEAVE_MS + EMPTY_MS;
/** One window with the wall beside it, in paving tiles, and the window's share of that. */
const WINDOW = 1.7;
const GLASS = 0.64;
const SLANT = 0.45;

/** Where the train is, from -1 before it comes in, through 0 where it stands, to 1 when it is gone. */
function trainAt(age: number): number {
  const time = age % ROUND_MS;
  if (time < ARRIVE_MS) return -((1 - time / ARRIVE_MS) ** 3);
  const leaving = time - ARRIVE_MS - STAND_MS;
  if (leaving < 0) return 0;
  return Math.min(1, leaving / LEAVE_MS) ** 3;
}

const wrap = (value: number) => value - Math.floor(value);

type Relief = { readonly high: number; readonly nx: number; readonly ny: number };

const BASE = 0.29;
const TOP = 0.17;

/** The height and the slope of the paving. Its first row of tiles has bars and the others studs. */
function relief(u: number, v: number): Relief {
  const bars = v < 1;
  const along = bars ? wrap(u) * BARS : wrap(u * STUDS);
  const dx = along - Math.max(0.5, Math.min(bars ? BARS - 0.5 : 0.5, along));
  const dy = wrap(v * (bars ? BARS : STUDS)) - 0.5;
  const out = Math.hypot(dx, dy);
  if (out > BASE) return { high: 0, nx: 0, ny: 0 };
  if (out < TOP) return { high: 1, nx: 0, ny: 0 };
  return { high: (BASE - out) / (BASE - TOP), nx: (dx / out) * 0.75, ny: (dy / out) * 0.75 };
}

/** The platform's floor under a train that is never seen, only the light of its windows. */
const compose: Compose = ({ width, height, dot, dark, pixels }) => {
  const theme = dark ? "dark" : "light";
  const inks = YELLOW[theme].map(packRgb);
  const eye = height * EYE;
  const near = height + eye;
  const wide = Math.min(TILE_PX.most, Math.max(TILE_PX.least, width * dot * TILE_PX.share));
  const tile = wide / dot / near;
  const edge = near / (height * EDGE + eye);
  const first = Math.floor(height * EDGE);
  const across = (x: number, y: number) => (x - width / 2) / (y + eye) / tile;
  const deep = (y: number) => (edge - near / (y + eye)) / tile;

  let lamp: Spot | null = null;
  let stood: number | null = null;
  const floor = packRgb(FLOOR[theme]);
  const half = width / 2 / (first + eye) / tile;
  const slant = SLANT * deep(height - 1);
  /** The train is twice this long, so it covers the picture where it stands. */
  const reach = half + slant + 1;

  return ({ age, still, pointer }) => {
    const rest = { x: width * 0.3, y: height * 0.1 };
    const aim = pointer ? { x: pointer.x, y: Math.max(height * 0.05, pointer.y) } : rest;
    const before = lamp;
    lamp = lamp
      ? { x: lamp.x + (aim.x - lamp.x) * 0.12, y: lamp.y + (aim.y - lamp.y) * 0.12 }
      : aim;
    const moved = !before || Math.hypot(lamp.x - before.x, lamp.y - before.y) > 0.2;
    const train = still ? 0 : trainAt(age);
    if (!moved && train === stood) return true;
    stood = train;
    const middle = train * reach * 2.2;

    /** One where a window lights the floor, zero where the train's wall shades it, else null. */
    const under = (u: number, v: number): number | null => {
      const at = u + v * SLANT - middle;
      if (Math.abs(at) > reach) return null;
      return Number(wrap(at / WINDOW + 0.2) < GLASS);
    };

    for (let y = 0; y < first; y++) {
      const seen = (y - first) / (height * FADE) + 0.9;
      const v = deep(y);
      for (let x = 0; x < width; x++) {
        const cast = seen > bayer(x, y) && under(across(x, y), v) === Number(dark);
        pixels[y * width + x] = cast ? floor : 0;
      }
    }

    const lampU = across(lamp.x, lamp.y);
    const lampV = deep(lamp.y);
    for (let y = first; y < height; y++) {
      const v = deep(y);
      for (let x = 0; x < width; x++) {
        const u = across(x, y);
        const at = y * width + x;
        if (wrap(u) < 0.012 || wrap(v) < 0.012) {
          pixels[at] = inks[1] ?? 0;
          continue;
        }
        const { high, nx, ny } = relief(u, v);
        const du = lampU - u;
        const dv = lampV - v;
        const away = Math.hypot(du, dv);
        const slope = high > 0 && high < 1;
        /** From -1 on the side turned from the lamp to 1 on the side turned to it. */
        const facing = slope ? (nx * du + ny * dv) / (0.75 * Math.max(away, 0.4)) : 0;
        const glow = Math.max(0, 1 - away / 3.2);
        const light = under(u, v);
        let value = dark ? 0.25 + glow * (light === 1 ? 0.05 : 0.36) : 0.5 + glow * 0.05;
        if (high === 1) value += dark ? 0.16 : 0.14;
        if (slope) value += facing * (dark ? 0.3 : 0.42);
        if (high === 0 && away > 0.01) {
          const cast = (0.11 + Math.min(0.12, away * 0.05)) / STUDS / away;
          if (relief(u + du * cast, v + dv * cast).high > 0) value -= 0.3;
        }
        if (light === 1 && dark) value += 0.49;
        if (light === 0 && !dark) value *= 0.52;
        const step = Math.max(0, Math.min(0.999, value)) * (inks.length - 1);
        const low = Math.floor(step);
        pixels[at] = inks[low + Number(step - low > bayer(x, y))] ?? 0;
      }
    }
    return true;
  };
};

export function PlatformFooter() {
  return (
    <footer className="relative isolate h-[clamp(34rem,22rem+32vw,60rem)] overflow-hidden bg-background">
      <Picture compose={compose} className="inset-0 -z-10 size-full" />
      <div className="home-frame flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-1.5 pt-6 sm:px-0">
        <div className="flex items-center gap-4">
          <HomeLogo className="flex h-9 items-center" logoClassName="h-[1.125rem] w-[5.75rem]" />
          <MadeBy />
        </div>
        <FooterNav />
      </div>
    </footer>
  );
}
