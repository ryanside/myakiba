export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/**
 * A straight painted crossing. u runs along it from the left to the right and v across it, down
 * the page, both in ground pixels.
 */
export type Crosswalk = {
  readonly x: number;
  readonly y: number;
  readonly alongX: number;
  readonly alongY: number;
  /** The crossing goes from -reach to reach. */
  readonly reach: number;
  readonly half: number;
};

/** One file of people who all walk the same way over a crossing. */
export type Lane = {
  readonly on: Crosswalk;
  readonly v: number;
  /** 1 walks from the crossing's start to its end, -1 walks back. */
  readonly way: 1 | -1;
};

export type Street = {
  readonly width: number;
  readonly height: number;
  /** CSS pixels per art pixel. */
  readonly scale: number;
  readonly crosswalks: readonly Crosswalk[];
  /** The lane lines and the stop line that lead down to the far crossing. */
  readonly bars: readonly Box[];
  readonly lanes: readonly Lane[];
  /** Ground pixels between two people in a lane. */
  readonly gap: number;
  /** The app window, which stands on the road like a building. */
  readonly building: Box;
  /** The place name painted on the road. */
  readonly name: { readonly x: number; readonly y: number; readonly size: number };
};

/** We look down at the road, so depth is shorter than width. */
export const TILT = 0.7;
/** Where the shadow of something one pixel tall ends. */
export const SUN = { x: 0.72, y: 0.36 } as const;

/** Half a walker's width, a whole walker's height and the way in from offscreen, in art pixels. */
const BODY = { side: 14, tall: 37, entry: 30 } as const;

/** The crossing behind the window, and how far apart its two lanes keep. */
const FAR = { half: 100, side: 60 } as const;
/** The width of one lane of cars. */
const LANE = 210;

type Point = { readonly x: number; readonly y: number };

function crosswalk(from: Point, to: Point, half: number): Crosswalk {
  const dx = to.x - from.x;
  const dy = (to.y - from.y) / TILT;
  const length = Math.hypot(dx, dy);
  return {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
    alongX: dx / length,
    alongY: dy / length,
    reach: length / 2,
    half,
  };
}

export function toScreen(walk: Crosswalk, u: number, v: number): Point {
  return {
    x: walk.x + walk.alongX * u - walk.alongY * v,
    y: walk.y + (walk.alongY * u + walk.alongX * v) * TILT,
  };
}

/** People keep left, as they do in Tokyo. */
const lanesOn = (on: Crosswalk, side: number): readonly Lane[] => [
  { on, v: -side, way: 1 },
  { on, v: side, way: -1 },
];

/** Dashed lane lines run down both sides of the words and end at a stop line. */
function lanePaint(width: number, stop: number, building: Box, scale: number): readonly Box[] {
  const bars: Box[] = [{ left: 0, top: stop - 5 * scale, right: width, bottom: stop }];
  const dash = 20 * scale;
  const inset = Math.min(64, building.left * 0.4);
  for (let out = inset; out < building.left; out += LANE) {
    for (const x of [building.left - out, building.right + out]) {
      for (let bottom = stop - dash; bottom > 0; bottom -= dash * 2) {
        bars.push({ left: x - 2 * scale, top: bottom - dash, right: x + 2 * scale, bottom });
      }
    }
  }
  return bars;
}

/**
 * A scramble lies open below the window, its lanes low enough that the window never cuts a head
 * off. A second crossing runs behind the window and shows on both sides of it.
 */
export function layStreet(width: number, height: number, building: Box): Street {
  const scale = width < 1100 ? 2 : 3;
  const phone = width < 640;
  const centre = width / 2;
  const run = centre + BODY.entry * scale;
  const slope = Math.min(0.48, ((height - building.bottom) * 0.34) / run);
  const lean = Math.hypot(1, slope / TILT) * TILT;
  const half = Math.min(150, 60 + width * 0.07);
  const side = half * 0.5;
  const corner = centre - building.left + BODY.side * scale;
  const middle = building.bottom + BODY.tall * scale + slope * corner + side * lean;
  const high = middle - run * slope;
  const low = middle + run * slope;
  const down = crosswalk({ x: centre - run, y: high }, { x: centre + run, y: low }, half);
  const up = crosswalk({ x: centre - run, y: low }, { x: centre + run, y: high }, half);

  const farY = building.top + (building.bottom - building.top) * 0.56;
  const far = crosswalk({ x: centre - run, y: farY }, { x: centre + run, y: farY }, FAR.half);
  const stop = farY - FAR.half * TILT - 9 * scale;

  const size = Math.min(96, 40 + width * 0.04);
  const free = middle + half * lean + slope * size * 1.9;
  return {
    width,
    height,
    scale,
    building,
    gap: Math.max(155 * scale, (down.reach * 2) / 5),
    crosswalks: phone ? [down, up] : [down, up, far],
    bars: phone ? [] : lanePaint(width, stop, building, scale),
    lanes: [...lanesOn(down, side), ...lanesOn(up, side), ...(phone ? [] : lanesOn(far, FAR.side))],
    name: { x: centre, y: (free + height) / 2, size },
  };
}
