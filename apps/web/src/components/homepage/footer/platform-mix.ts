import { pack } from "@/components/homepage/dither";
import type { Compose } from "./picture";
import { BARS, FADE, FLOOR, followLamp, layFloor, STUDS, trainAt, wrap } from "./platform-plan";
import { packRgb } from "./stage";
import type { Rgb } from "./stage";

/** The flat tones of the paving, for one light. A stud has a lit side, a side and a dark side. */
type Tones = {
  readonly joint: Rgb;
  readonly ground: Rgb;
  readonly cast: Rgb;
  readonly dark: Rgb;
  readonly side: Rgb;
  readonly top: Rgb;
  readonly lit: Rgb;
};

const SUN: Tones = {
  joint: [226, 150, 0],
  ground: [255, 200, 10],
  cast: [226, 150, 0],
  dark: [178, 108, 0],
  side: [246, 178, 0],
  top: [255, 216, 56],
  lit: [255, 244, 176],
};
const SHADE: Tones = {
  joint: [184, 112, 0],
  ground: [226, 150, 0],
  cast: [186, 116, 0],
  dark: [140, 80, 0],
  side: [208, 134, 0],
  top: [240, 168, 10],
  lit: [255, 208, 70],
};
const WINDOW: Tones = {
  joint: [112, 72, 0],
  ground: [246, 176, 0],
  cast: [160, 104, 0],
  dark: [92, 56, 0],
  side: [226, 150, 0],
  top: [255, 206, 64],
  lit: [255, 240, 160],
};
/** The paving at night outside the windows, near the lamp, further off and out of its reach. */
const NIGHT: readonly Tones[] = [
  {
    joint: [60, 38, 0],
    ground: [116, 75, 0],
    cast: [62, 40, 0],
    dark: [32, 20, 0],
    side: [100, 64, 0],
    top: [160, 106, 0],
    lit: [238, 172, 30],
  },
  {
    joint: [44, 28, 0],
    ground: [84, 54, 0],
    cast: [42, 27, 0],
    dark: [22, 14, 0],
    side: [72, 46, 0],
    top: [120, 79, 0],
    lit: [186, 126, 4],
  },
  {
    joint: [30, 20, 0],
    ground: [56, 36, 0],
    cast: [27, 17, 0],
    dark: [14, 9, 0],
    side: [48, 31, 0],
    top: [84, 55, 0],
    lit: [134, 88, 0],
  },
];
/** Where the lamp's light drops to the next band, in tiles. */
const BANDS = [1.45, 2.5] as const;

/** The train's light on the plain floor: how strong it is from this share of its length on. */
const FLOOR_BANDS = [
  { from: 0, strong: 0.3 },
  { from: 0.2, strong: 0.62 },
  { from: 0.52, strong: 1 },
] as const;

const BASE = 0.3;
const TOP = 0.19;
/** How high a stud stands, in tiles. */
const HIGH = 0.022;
const LAYERS = 6;

const PART = { joint: 0, ground: 1, slope: 2, rim: 3, top: 4 } as const;

/** From the nearest stud or bar to a place on the paving, in its own cell. Bars fill the first row. */
function fromStud(u: number, v: number) {
  const bars = v < 1;
  const count = bars ? BARS : STUDS;
  const along = wrap(u) * count;
  const spine = bars ? Math.max(0.5, Math.min(BARS - 0.5, along)) : Math.floor(along) + 0.5;
  return { dx: along - spine, dy: wrap(v * count) - 0.5, count };
}

/** The platform's paving in flat tones: each stud a lit side, a top, a dark side and one shadow. */
export const composeMix: Compose = (surface) => {
  const { width, height, dark, pixels } = surface;
  const { first, across, deep, under, fine } = layFloor(surface);
  const follow = followLamp(width, height);
  const [r, g, b] = FLOOR[dark ? "dark" : "light"];
  const floor = FLOOR_BANDS.map(({ from, strong }) => ({
    from,
    ink: pack(r, g, b, Math.round(strong * 255)),
  }));
  const inked = (tones: Tones) => ({
    joint: packRgb(tones.joint),
    ground: packRgb(tones.ground),
    cast: packRgb(tones.cast),
    dark: packRgb(tones.dark),
    side: packRgb(tones.side),
    top: packRgb(tones.top),
    lit: packRgb(tones.lit),
  });
  const lightInks = inked(dark ? WINDOW : SUN);
  const nightInks = (dark ? NIGHT : [SHADE, SHADE, SHADE]).map(inked);

  const parts = new Uint8Array(width * height);
  /** The place on the floor under what a dot shows, and the way its slope faces. */
  const us = new Float32Array(width * height);
  const vs = new Float32Array(width * height);
  const nx = new Float32Array(width * height);
  const ny = new Float32Array(width * height);

  for (let y = first; y < height; y++) {
    const lift = Math.max(1, HIGH / fine(y));
    const v = deep(y);
    const level = y === first || Math.floor(v) !== Math.floor(deep(y - 1));
    for (let x = 0; x < width; x++) {
      const at = y * width + x;
      const u = across(x, y);
      us[at] = u;
      vs[at] = v;
      parts[at] = level || wrap(u) < Math.max(0.012, fine(y)) ? PART.joint : PART.ground;
      for (let layer = LAYERS; layer >= 0; layer--) {
        const up = layer / LAYERS;
        const row = y + lift * up;
        const shownU = across(x, row);
        const shownV = deep(row);
        const { dx, dy, count } = fromStud(shownU, shownV);
        const out = Math.hypot(dx, dy);
        if (out > BASE + (TOP - BASE) * up) continue;
        // The rim is two dots high and wide at least, whichever way the lamp stands.
        const farX = fine(row) * count * 2 * Math.abs(dx / Math.max(out, 0.001));
        const farY = (shownV - deep(row - 2)) * count * Math.abs(dy / Math.max(out, 0.001));
        if (layer < LAYERS) parts[at] = PART.slope;
        else parts[at] = out > TOP - Math.hypot(farX, farY) ? PART.rim : PART.top;
        us[at] = shownU;
        vs[at] = shownV;
        nx[at] = dx / Math.max(out, 0.001);
        ny[at] = dy / Math.max(out, 0.001);
        break;
      }
    }
  }

  /** Gives a dot that is alone in its tone the tone beside it, so every cluster stays whole. */
  const dropCrumbs = () => {
    for (let at = first * width + 1; at < pixels.length - width - 1; at++) {
      const ink = pixels[at];
      if (ink === pixels[at - 1] || ink === pixels[at + 1]) continue;
      if (ink === pixels[at - width] || ink === pixels[at + width]) continue;
      if (parts[at] !== PART.joint) pixels[at] = pixels[at - 1] ?? 0;
    }
  };

  let stood: number | null = null;
  return (moment) => {
    const { lamp, moved } = follow(moment);
    const train = moment.still ? 0 : trainAt(moment.age);
    if (!moved && train === stood) return true;
    stood = train;

    const fade = height * FADE * 0.9;
    for (let y = 0; y < first; y++) {
      const ink = floor.findLast(({ from }) => 1 - (first - y) / fade >= from)?.ink ?? 0;
      const v = deep(y);
      for (let x = 0; x < width; x++) {
        const cast = ink !== 0 && under(across(x, y), v, train) === Number(dark);
        pixels[y * width + x] = cast ? ink : 0;
      }
    }

    const lampU = across(lamp.x, lamp.y);
    const lampV = deep(lamp.y);
    for (let at = first * width; at < pixels.length; at++) {
      const u = us[at] ?? 0;
      const v = vs[at] ?? 0;
      const du = lampU - u;
      const dv = lampV - v;
      const away = Math.hypot(du, dv);
      const light = under(u, v, train);
      const bright = dark ? light === 1 : light !== 0;
      const band = Number(away > BANDS[0]) + Number(away > BANDS[1]);
      const inks = (bright ? lightInks : nightInks[band]) ?? lightInks;
      const part = parts[at];
      let ink = inks.ground;
      if (part === PART.joint) ink = inks.joint;
      else if (part === PART.top) ink = inks.top;
      else if (part !== PART.ground) {
        const facing = ((nx[at] ?? 0) * du + (ny[at] ?? 0) * dv) / Math.max(away, 0.3);
        ink = part === PART.rim ? inks.top : inks.side;
        if (facing > 0.35) ink = inks.lit;
        else if (facing < -0.2 && part === PART.slope) ink = inks.dark;
      } else if (away > 0.01) {
        const reach = (0.11 + Math.min(0.12, away * 0.05)) / STUDS / away;
        const { dx, dy } = fromStud(u + du * reach, v + dv * reach);
        if (Math.hypot(dx, dy) < BASE) ink = inks.cast;
      }
      pixels[at] = ink;
    }
    dropCrumbs();
    return true;
  };
};
