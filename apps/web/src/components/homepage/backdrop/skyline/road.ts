import { pack } from "@/components/homepage/dither";
import { blockAt, middleOf, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { crossingOn } from "./crossing";
import type { Theme } from "./plate";
import type { Level, Rgb, Scene } from "./scene";

/** The light one sign lays on the wet road. */
type Pool = {
  readonly color: Rgb;
  readonly power: number;
  /** Half its width in dots, on a street of `FULL` columns. */
  readonly half: number;
  /** How far it lies beside its sign, so that the road stays black between two of them. */
  readonly aside: number;
};

/** The few signs strong enough to lie in the road. */
const POOLS: ReadonlyMap<number, Pool> = new Map([
  [2, { color: [255, 34, 46], power: 0.95, half: 42, aside: -4 }],
  [1, { color: [255, 164, 16], power: 1, half: 47, aside: 40 }],
  [22, { color: [36, 150, 255], power: 0.92, half: 45, aside: -18 }],
  [12, { color: [172, 238, 28], power: 0.9, half: 38, aside: -26 }],
  [11, { color: [255, 92, 10], power: 1, half: 50, aside: 16 }],
]);
const FULL = 400;

/** What a part of the road is without light, and how much of a light's colour it takes on. */
type Material = { readonly own: Rgb; readonly takes: number };

type Look = {
  readonly tar: Material;
  readonly bar: Material;
  readonly kerb: Rgb;
  /** How far the heart of a pool goes to white on a bar. */
  readonly heart: number;
};

const LOOKS = {
  dark: {
    tar: { own: [9, 9, 10], takes: 0.52 },
    bar: { own: [44, 44, 47], takes: 1 },
    kerb: [43, 43, 44],
    heart: 0.36,
  },
  light: {
    tar: { own: [31, 32, 36], takes: 0.6 },
    bar: { own: [246, 246, 248], takes: 0.46 },
    kerb: [198, 198, 202],
    heart: 0,
  },
} as const satisfies Record<Theme, Look>;
const KERB_ROWS = 2;
const HEART_FROM = 0.6;
const STOPS = 2;

/** The water moves this many times a second, and comes round after so many seconds. */
const MOVES = 4;
const ROUND = 14;

type Placed = Pool & {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly wide: number;
  readonly tall: number;
};

function place(
  columns: number,
  depth: number,
  lamps: ReadonlyMap<number, readonly number[]>,
): readonly Placed[] {
  const scale = Math.min(1, columns / FULL);
  return [...lamps].flatMap(([id, pixels]) => {
    const pool = POOLS.get(id);
    if (!pool) return [];
    let [left, right] = [columns, 0];
    for (const at of pixels) {
      left = Math.min(left, at % columns);
      right = Math.max(right, at % columns);
    }
    return {
      ...pool,
      id,
      x: (left + right) / 2 + pool.aside * scale,
      y: depth * 0.74,
      wide: pool.half * scale,
      tall: Math.max(16, depth * 0.62),
    };
  });
}

/** How the water bends one pool's edge now: sideways at each row, and up or down at each column. */
function bend(i: number, turn: number, columns: number, depth: number) {
  const across = (y: number) =>
    8 * Math.sin(y / 12 + i * 1.7 + Math.sin(turn)) +
    3 * Math.sin(y / 5 + i - turn) +
    3 * Math.sin(turn + i * 2);
  const down = (x: number) =>
    6 * Math.sin(x / 23 + i * 2.3 + Math.cos(turn)) + 3 * Math.sin(x / 9 - turn + i);
  const [narrow, shallow] = [Math.min(1, columns / FULL), Math.min(1, depth / 60)];
  return {
    across: Float32Array.from({ length: depth }, (_, y) => across(y) * narrow),
    down: Float32Array.from({ length: columns }, (_, x) => down(x) * shallow),
  };
}

/** The farthest the water bends an edge, in dots. */
const MOST_BENT = 14;

export type Road = (target: Uint32Array, level: Level, phase: number) => void;

/** A dark, wet road. The signs lie in it as wide pools whose edges the water slowly bends, and the
    crossing's bars catch the light that falls on them. */
export function createRoad(
  { columns, rows, kerb }: Scene,
  lamps: ReadonlyMap<number, readonly number[]>,
  theme: Theme,
): Road {
  const depth = Math.max(0, rows - kerb);
  const pools = place(columns, depth, lamps);
  const painted = crossingOn(columns, depth);
  const { tar, bar, kerb: edge, heart } = LOOKS[theme];
  const drawn = new Uint32Array(columns * depth);
  const kerbColor = pack(edge[0], edge[1], edge[2], 255);
  let shown = "";

  /** The light at every dot now, squared, and the pool that most of it comes from. */
  const wet = new Float32Array(columns * depth);
  const most = new Float32Array(columns * depth);
  const whose = new Uint8Array(columns * depth);

  const pour = (levels: readonly number[], turn: number) => {
    wet.fill(0);
    most.fill(0);
    for (const [i, { x: middle, y: centre, wide, tall, power }] of pools.entries()) {
      const { across, down } = bend(i, turn, columns, depth);
      const bright = power * (levels[i] ?? 0);
      const from = Math.max(0, Math.floor(middle - wide - MOST_BENT));
      const to = Math.min(columns, Math.ceil(middle + wide + MOST_BENT));
      for (let y = 0; y < depth; y++) {
        for (let x = from; x < to; x++) {
          const dx = (x + (across[y] ?? 0) - middle) / wide;
          const dy = (y + (down[x] ?? 0) - centre) / tall;
          const left = 1 - dx * dx - dy * dy;
          if (left <= 0) continue;
          const own = left ** 1.25 * bright;
          const at = y * columns + x;
          wet[at] = (wet[at] ?? 0) + own * own;
          if (own <= (most[at] ?? 0)) continue;
          most[at] = own;
          whose[at] = i;
        }
      }
    }
  };

  const dotAt = (x: number, y: number) =>
    Math.min(depth - 1, Math.round(y)) * columns + Math.min(columns - 1, Math.round(x));
  const light: Field = (x, y) => Math.sqrt(wet[dotAt(x, y)] ?? 0);

  const draw = (levels: readonly number[], turn: number) => {
    pour(levels, turn);
    for (let at = columns * KERB_ROWS; at < drawn.length; at++) {
      const x = at % columns;
      const y = Math.floor(at / columns);
      const onBar = painted[at] === 1;
      const { own, takes } = onBar ? bar : tar;
      const level = settle(light, x, y, STOPS);
      const block = level > 0 ? blockAt(light, x, y) : 1;
      const pool = pools[whose[dotAt(middleOf(x, block), middleOf(y, block))] ?? 0];
      const color = pool?.color ?? own;
      const white = onBar ? Math.max(0, (level - HEART_FROM) / (1 - HEART_FROM)) * heart : 0;
      const tone = (c: number) => {
        const ink = (color[c] ?? 0) + (255 - (color[c] ?? 0)) * white;
        return Math.round((own[c] ?? 0) + (ink - (own[c] ?? 0)) * takes * level);
      };
      drawn[at] = pack(tone(0), tone(1), tone(2), 255);
    }
    drawn.fill(kerbColor, 0, columns * KERB_ROWS);
  };

  return (target, level, phase) => {
    if (depth === 0) return;
    const levels = pools.map(({ id }) => level(id));
    const step = Math.max(0, Math.floor(phase * MOVES)) % (MOVES * ROUND);
    const key = `${step} ${levels.join(" ")}`;
    if (key !== shown) draw(levels, (step / (MOVES * ROUND)) * Math.PI * 2);
    shown = key;
    target.set(drawn, kerb * columns);
  };
}
