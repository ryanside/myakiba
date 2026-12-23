import { pack } from "@/components/homepage/dither";
import { blockAt, middleOf, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { between, CORNER, Lights } from "./place";
import type { Rgb, Theme } from "./place";

/** Where a sign's light lands on the wet road, how wide and deep it lies, and how strong it is. */
type Pool = {
  readonly at: readonly [x: number, y: number];
  readonly size: readonly [wide: number, deep: number];
  readonly color: Rgb;
  readonly power: number;
};

/** One pool under each of the town's big signs. The road stays black between them. */
const POOLS: readonly Pool[] = [
  { at: [38, 455], size: [46, 50], color: [255, 170, 40], power: 0.62 },
  { at: [186, 462], size: [58, 62], color: [255, 168, 20], power: 1 },
  { at: [250, 468], size: [44, 50], color: [255, 58, 136], power: 0.86 },
  { at: [306, 458], size: [44, 46], color: [40, 150, 255], power: 0.72 },
  { at: [430, 458], size: [62, 66], color: [255, 40, 40], power: 0.98 },
];

/** The light drifts round once in so many instants, and then again. */
export const INSTANTS = 12;

/** The crossing: its first and last row, the row its stripes run together in, and their width. */
const CROSSING = { top: 426, bottom: 500, meet: 205, wide: 0.112 } as const;

const onStripe = (x: number, y: number): boolean => {
  if (y < CROSSING.top || y >= CROSSING.bottom) return false;
  const across = (x + 0.5 - CORNER.width / 2) / (y - CROSSING.meet) / CROSSING.wide;
  return Math.abs(across - Math.round(across)) < 0.25;
};

type Ground = {
  readonly asphalt: Rgb;
  readonly paint: Rgb;
  readonly kerb: Rgb;
  /** How much of a full light the asphalt and the white paint give back. */
  readonly gives: readonly [asphalt: number, paint: number];
};

const GROUND = {
  dark: { asphalt: [14, 14, 16], paint: [48, 48, 51], kerb: [46, 46, 49], gives: [0.4, 1] },
  light: {
    asphalt: [31, 32, 36],
    paint: [244, 244, 246],
    kerb: [196, 197, 200],
    gives: [0.5, 0.42],
  },
} satisfies Record<Theme, Ground>;

/** The heart of a pool on white paint, at night. */
const HOT: Rgb = [255, 255, 240];

/** A pool is over where its bent distance from its middle passes this. */
const EDGE = 3.6;
/** The furthest that a bend moves an edge. */
const BEND = 13;

/** The pools at one instant. The wet road bends their edges, and the bends drift. */
function poolsAt(instant: number): Lights {
  const turn = (instant / INSTANTS) * Math.PI * 2;
  const lights = new Lights(CORNER.width, CORNER.height);
  for (const [i, { at, size, color, power }] of POOLS.entries()) {
    const wide = Math.ceil(size[0] * Math.sqrt(EDGE)) + BEND;
    const deep = Math.ceil(size[1] * Math.sqrt(EDGE)) + BEND;
    for (let y = at[1] - deep; y < Math.min(CORNER.height, at[1] + deep); y++) {
      const aside =
        7 * Math.sin(y / 9.5 + i * 1.7) +
        3.2 * Math.sin(y / 4.1 + i - turn) +
        2 * Math.sin(turn + i * 2);
      for (let x = Math.max(0, at[0] - wide); x < Math.min(CORNER.width, at[0] + wide); x++) {
        const down = 6 * Math.sin(x / 21 + i * 2.3) + 2.2 * Math.sin(x / 11 - turn + i);
        const off = ((x + aside - at[0]) / size[0]) ** 2 + ((y + down - at[1]) / size[1]) ** 2;
        if (off < EDGE) lights.add(x, y, color, power * Math.exp(-1.15 * off));
      }
    }
  }
  return lights;
}

/**
 * The wet road at one instant, from the kerb down. `rows` is where the hero ends, counted from the
 * sky's top: the crossing keeps its place above that end, so a short hero shows it too.
 */
export function paintRoad(theme: Theme, rows: number, instant: number): ImageData {
  const { asphalt, paint, kerb, gives } = GROUND[theme];
  const top = CORNER.kerb[theme];
  const { width, height } = CORNER;
  const drop = height - rows;
  const road = new ImageData(width, Math.max(1, rows - top));
  const pixels = new Uint32Array(road.data.buffer);
  const pools = poolsAt(instant);
  const strength: Field = (x, y) => pools.level(x, y);
  const edge = top + 3;
  for (let at = 0; at < pixels.length; at++) {
    const x = at % width;
    const row = top + Math.floor(at / width);
    const y = row + drop;
    const striped = onStripe(x, y);
    const ground = striped ? paint : asphalt;
    const level = row < edge ? 0 : settle(strength, x, y, 2);
    let ink: Rgb = row < edge ? kerb : ground;
    if (level > 0) {
      const block = blockAt(strength, x, y);
      const color = pools.color(middleOf(x, block), middleOf(y, block));
      const hot = theme === "dark" && striped ? Math.max(0, level - 0.6) * 1.5 : 0;
      ink = between(ground, between(color, HOT, hot), level * gives[striped ? 1 : 0]);
    }
    pixels[at] = pack(Math.round(ink[0]), Math.round(ink[1]), Math.round(ink[2]), 255);
  }
  return road;
}
