import { bayer } from "@/components/homepage/dither";
import { FooterNav, HomeLogo, MadeBy } from "./links";
import { Picture } from "./picture";
import type { Compose } from "./picture";
import { composeMix } from "./platform-mix";
import { BARS, FADE, FLOOR, followLamp, layFloor, STUDS, trainAt, wrap } from "./platform-plan";
import { packRgb } from "./stage";
import type { Rgb } from "./stage";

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
const compose: Compose = (surface, canvas) => {
  if (surface.mix) return composeMix(surface, canvas);
  const { width, height, dark, pixels } = surface;
  const theme = dark ? "dark" : "light";
  const inks = YELLOW[theme].map(packRgb);
  const { first, across, deep, under } = layFloor(surface);
  const follow = followLamp(width, height);
  let stood: number | null = null;
  const floor = packRgb(FLOOR[theme]);

  return (moment) => {
    const { lamp, moved } = follow(moment);
    const train = moment.still ? 0 : trainAt(moment.age);
    if (!moved && train === stood) return true;
    stood = train;

    for (let y = 0; y < first; y++) {
      const seen = (y - first) / (height * FADE) + 0.9;
      const v = deep(y);
      for (let x = 0; x < width; x++) {
        const cast = seen > bayer(x, y) && under(across(x, y), v, train) === Number(dark);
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
        const light = under(u, v, train);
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
