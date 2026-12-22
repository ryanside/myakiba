import { dice } from "@/components/homepage/mix";
import { FAR_CITY, throwColor } from "./scene";
import type { Rgb, Scene } from "./scene";

/** One flat block of a reflection. The blocks of one light touch, so together they are solid. */
export type Block = {
  readonly id: number;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly color: Rgb;
  readonly tone: number;
  /** A core covers what lies under it. A ring only brightens it. */
  readonly core: boolean;
};

/** A light as the road sees it. Rows are counted up from the kerb. */
type Mirrored = {
  readonly id: number;
  readonly left: number;
  readonly right: number;
  readonly low: number;
  readonly high: number;
  readonly power: number;
  /** Its colours from the foot up. */
  readonly colors: readonly Rgb[];
};

const COLOR_ROWS = 16;
const WIDEST = 22;
/** A light needs this many rows of road to read as itself. */
const SHORTEST = 20;
/** Less than this many rows at the reader's feet are too few to start another light in. */
const SLIVER = 9;
const BRIGHTEST = 165;
/** The far town is a line of small signs, and its light reaches the road weaker. */
const FAR_WIDEST = 9;
const FAR_POWER = 0.6;
/** The core and the darker rings around it, from the widest in. */
const RINGS = [
  { wider: 6, tone: 0.2 },
  { wider: 2, tone: 0.5 },
  { wider: 0, tone: 1 },
] as const;

/** How much of a light the road gives back at a share of its depth. */
const toneAt = (share: number) => 1 - 0.68 * share ** 0.8;

/** The steps of a reflection from one row to another. They grow taller toward the reader. */
function stepsBetween(from: number, to: number, roll: () => number) {
  const steps: { readonly top: number; readonly bottom: number }[] = [];
  for (let top = from; top < to;) {
    const tall = Math.round(3 + top * 0.2 + roll() * 2);
    const bottom = to - top - tall < 3 ? to : top + tall;
    steps.push({ top, bottom });
    top = bottom;
  }
  return steps;
}

/** Lime and white look far brighter than red and blue, so on the road they come down to them. */
function evened(rgb: Rgb): Rgb {
  const looks = rgb[0] * 0.3 + rgb[1] * 0.59 + rgb[2] * 0.11;
  const share = Math.min(1, BRIGHTEST / Math.max(1, looks));
  return [rgb[0] * share, rgb[1] * share, rgb[2] * share];
}

/** Numbers as runs that part where more than `gap` are missing, or where one is as long as `most`. */
function runsOf(numbers: Iterable<number>, gap: number, most: number) {
  const runs: [first: number, last: number][] = [];
  for (const at of [...new Set(numbers)].toSorted((a, b) => a - b)) {
    const run = runs.at(-1);
    if (run && at - run[1] <= gap && at - run[0] < most) run[1] = at;
    else runs.push([at, at]);
  }
  return runs;
}

/** A light as the road sees it, front by front where it is a row of shops. */
function mirror(scene: Scene, id: number, pixels: readonly number[]): readonly Mirrored[] {
  const { columns, kerb, shine, ground } = scene;
  const far = ground[pixels[0] ?? 0] === FAR_CITY;
  const across = (at: number) => at % columns;
  const up = (at: number) => kerb - Math.floor(at / columns);
  return runsOf(pixels.map(across), 3, far ? FAR_WIDEST : WIDEST).flatMap(([left, right]) => {
    const front = pixels.filter((at) => across(at) >= left && across(at) <= right);
    return runsOf(front.map(up), 6, Infinity).flatMap(([low, high]) => {
      const lit = front.filter((at) => up(at) >= low && up(at) <= high);
      if (right - left < 3 || lit.length < 12) return [];
      const bands = Map.groupBy(lit, (at) =>
        Math.floor((up(at) - low) / (far ? Infinity : COLOR_ROWS)),
      );
      const colors = [...bands]
        .toSorted(([a], [b]) => a - b)
        .map(([, own]) => evened(throwColor(shine, own)));
      return [{ id, left, right, low, high, power: far ? FAR_POWER : 1, colors }];
    });
  });
}

/** How strong a light's colour is, so white and brown count least. */
const vividness = ({ colors, power }: Mirrored) =>
  power * Math.max(...colors.map((rgb) => Math.max(...rgb) - Math.min(...rgb)));

/**
 * The neon in the wet road, widest and darkest blocks first. The lights over one place lie in the
 * road in their own order, closed up, and the last one runs on to the reader's feet.
 */
export function mirrorLights(
  scene: Scene,
  lamps: ReadonlyMap<number, readonly number[]>,
): readonly Block[] {
  const depth = scene.rows - scene.kerb;
  if (depth < 4) return [];
  const over = (one: Mirrored, other: Mirrored) =>
    Math.min(one.right, other.right) - Math.max(one.left, other.left) + 1 >
    Math.min(one.right - one.left, other.right - other.left) * 0.4;
  // Over one place only so many lights fit the road, so the most vivid ones get it.
  const room = Math.max(1, Math.floor(depth / SHORTEST));
  const kept: Mirrored[] = [];
  const lights = [...lamps].flatMap(([id, pixels]) => mirror(scene, id, pixels));
  for (const light of lights.toSorted((a, b) => vividness(b) - vividness(a))) {
    const taken = kept.filter((other) => over(light, other)).length;
    if (taken < (light.power > FAR_POWER ? room : 1)) kept.push(light);
  }
  const laid: { readonly light: Mirrored; readonly start: number; readonly end: number }[] = [];
  for (const light of kept.toSorted((a, b) => a.low - b.low)) {
    const start = laid
      .filter((below) => over(light, below.light))
      .reduce((most, { end }) => Math.max(most, end), 0);
    laid.push({
      light,
      start,
      end: start + Math.min(2 * SHORTEST, Math.max(SHORTEST, light.high - light.low)),
    });
  }
  const longest = laid.reduce((most, { end }) => Math.max(most, end), 1);
  const scale = depth / longest;
  const shown = laid.filter(
    ({ light, start }) =>
      start === 0 || (light.power > FAR_POWER && start * scale <= depth - SLIVER),
  );
  const blocks = shown.flatMap(({ light, ...span }, i) => {
    const start = Math.round(span.start * scale);
    const last = !shown.some((above) => above.start >= span.end && over(light, above.light));
    const end = last ? depth : Math.min(depth, Math.round(span.end * scale));
    const { id, left, right, power, colors } = light;
    const roll = dice(id * 131 + i * 17 + 5);
    const flow = Math.min(3, (right - left) / 5);
    const inset = Math.min(2, Math.floor((right - left) / 6));
    return stepsBetween(start, end, roll).map(({ top, bottom }) => {
      const drift = (roll() * 2 - 1) * flow;
      return {
        id,
        top: scene.kerb + top,
        bottom: scene.kerb + bottom,
        left: left + inset + Math.round(drift),
        right: right - inset + Math.round(drift + roll() * 2 - 1),
        color: colors[Math.floor(((top - start) / (end - start)) * colors.length)] ?? colors[0],
        tone: power * toneAt(top / depth),
      };
    });
  });
  return RINGS.flatMap(({ wider, tone }) =>
    blocks.map((block) => ({
      ...block,
      color: block.color ?? [0, 0, 0],
      left: block.left - wider,
      right: block.right + wider,
      tone: block.tone * tone,
      core: wider === 0,
    })),
  );
}
