export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/**
 * A straight walk over the road, from the left to the right. u runs along it and v across it,
 * down the page, both in ground pixels.
 */
export type Route = {
  readonly x: number;
  readonly y: number;
  readonly alongX: number;
  readonly alongY: number;
  /** The walk goes from -reach to reach. */
  readonly reach: number;
  /** The painted crossing's edge above and below the walk. */
  readonly brim: number;
  readonly half: number;
  /** How far people spread above and below the walk. */
  readonly rise: number;
  readonly spread: number;
  /** How many people walk here at once. */
  readonly people: number;
  /** Paints a zebra crossing under the walk. */
  readonly striped: boolean;
  /** Passes close under the buttons, so nobody tall walks here. */
  readonly low: boolean;
};

type Lane = Omit<Route, "x" | "y" | "alongX" | "alongY" | "reach">;

export type Street = {
  readonly width: number;
  readonly height: number;
  /** CSS pixels per art pixel. */
  readonly scale: number;
  readonly routes: readonly Route[];
  readonly window: Box | undefined;
  /** The place name painted on the road. */
  readonly name: { readonly x: number; readonly y: number; readonly size: number } | undefined;
};

/** We look down at the road, so depth is shorter than width. */
export const TILT = 0.7;
/** Where the shadow of something one pixel tall ends. */
export const SUN = { x: 0.72, y: 0.36 } as const;

type Point = { readonly x: number; readonly y: number };

function route(from: Point, to: Point, lane: Lane): Route {
  const dx = to.x - from.x;
  const dy = (to.y - from.y) / TILT;
  const length = Math.hypot(dx, dy);
  return {
    x: (from.x + to.x) / 2,
    y: (from.y + to.y) / 2,
    alongX: dx / length,
    alongY: dy / length,
    reach: length / 2,
    ...lane,
  };
}

export function toScreen(walk: Route, u: number, v: number) {
  return {
    x: walk.x + walk.alongX * u - walk.alongY * v,
    y: walk.y + (walk.alongY * u + walk.alongX * v) * TILT,
  };
}

const scaleFor = (width: number) => (width < 1100 ? 2 : 3);

/** Half a walker's width and a whole walker's height, in art pixels, with room to spare. */
const BODY = { side: 14, tall: 35, entry: 30 } as const;

/** How far up a crossing may reach, on the ground, before it touches words. */
type Room = { readonly paint: number; readonly people: number };

type Fit = { readonly slope: number; readonly room: Room };

/** Two diagonals that cross at `middle`, no steeper than keeps them clear of the words. */
function scramble(middle: Point, steepest: number, words: readonly Box[], scale: number): Fit {
  const roomAt = (slope: number): Room => {
    const stretch = TILT * Math.hypot(1, slope / TILT);
    const gap = (aside: number, above: number) =>
      Math.min(
        ...words.map((box) => {
          const out = Math.max(middle.x - box.left, box.right - middle.x) + aside;
          const reach = Math.min(out, middle.x + BODY.side * scale);
          return (middle.y - slope * reach - box.bottom - above) / stretch;
        }),
      );
    return { paint: gap(12, 12), people: gap(BODY.side * scale, BODY.tall * scale) };
  };
  let slope = steepest;
  while (slope > 0.12 && roomAt(slope).people < 16 * scale) slope -= 0.01;
  return { slope, room: roomAt(slope) };
}

function diagonals(middle: Point, run: number, slope: number, lane: Lane): readonly Route[] {
  const drop = run * slope;
  return [
    route(
      { x: middle.x - run, y: middle.y - drop },
      { x: middle.x + run, y: middle.y + drop },
      lane,
    ),
    route(
      { x: middle.x - run, y: middle.y + drop },
      { x: middle.x + run, y: middle.y - drop },
      lane,
    ),
  ];
}

const breadth = (width: number) => Math.min(150, 60 + width * 0.07);

/** The scramble's two diagonals meet behind the app window. */
export function heroStreet(
  width: number,
  height: number,
  window: Box,
  words: readonly Box[],
): Street {
  const scale = scaleFor(width);
  const base = { width, height, scale, window, name: undefined };
  const out = BODY.entry * scale;
  const foot = height - 3 * scale;
  if (width < 640) return { ...base, routes: phoneRoutes(width, window, foot, out) };

  const enter = Math.min(150, (window.right - window.left) * 0.14);
  const side = { x: window.left + enter, y: window.top };
  const steepest = (window.bottom - window.top) / 2 / (width / 2 - side.x);
  const fit = (slope: number) => ({ x: width / 2, y: side.y + slope * (width / 2 - side.x) });
  let slope = steepest;
  let found = scramble(fit(slope), slope, words, scale);
  while (found.slope < slope && slope > 0.14) {
    slope -= 0.02;
    found = scramble(fit(slope), slope, words, scale);
  }
  const middle = fit(slope);
  const run = Math.min(middle.x + out, (middle.y + BODY.entry * scale) / slope);
  const half = breadth(width);
  const crowd = Math.round(Math.hypot(run, run * slope) / (16 * scale));
  const lane = {
    half,
    brim: Math.min(half, found.room.paint),
    rise: Math.max(0, Math.min(half * 0.85, found.room.people)),
    spread: half * 0.85,
    people: Math.min(26, crowd),
    striped: true,
    low: false,
  };
  const strip = { ...lane, rise: 4, spread: 4, striped: false, low: true, people: 3 };
  const peek = window.top + 15 * scale;
  return {
    ...base,
    routes: [
      ...diagonals(middle, run, slope, lane),
      route({ x: -out, y: peek }, { x: width + out, y: peek }, strip),
      route({ x: -out, y: foot }, { x: width + out, y: foot }, strip),
    ],
  };
}

/** A phone's words fill its width, so the crossings pass just behind the window's two ends. */
function phoneRoutes(width: number, window: Box, foot: number, out: number): readonly Route[] {
  const lane = {
    half: 74,
    brim: 74,
    rise: 12,
    spread: 12,
    people: 6,
    striped: true,
    low: true,
  };
  return [
    route({ x: -out, y: window.top + 74 }, { x: width + out, y: window.top - 2 }, lane),
    route({ x: -out, y: foot + 8 }, { x: width + out, y: foot - 40 }, { ...lane, rise: 4 }),
  ];
}

/** The window is gone, and the whole scramble lies open under the closing words. */
export function closingStreet(
  width: number,
  height: number,
  room: number,
  words: readonly Box[],
): Street {
  const scale = scaleFor(width);
  const middle = { x: width / 2, y: height - room * 0.52 };
  const run = width / 2 + BODY.entry * scale;
  const { slope, room: free } = scramble(middle, (room * 0.34) / run, words, scale);
  const half = breadth(width);
  const lane = {
    half,
    brim: Math.min(half, free.paint),
    rise: Math.max(0, Math.min(half * 0.95, free.people)),
    spread: half * 0.95,
    people: Math.min(20, Math.round((run * 2) / (27 * scale))),
    striped: true,
    low: false,
  };
  return {
    width,
    height,
    scale,
    window: undefined,
    name: { x: middle.x, y: height - room * 0.13, size: Math.min(96, 40 + width * 0.04) },
    routes: diagonals(middle, run, slope, lane),
  };
}
