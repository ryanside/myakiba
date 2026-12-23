import { hex } from "../crossing/sprite";
import { box, line } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { CABINET } from "./cabinet";
import type { Hall } from "./layout";
import { poolLight, shine } from "./light";
import type { Pool } from "./light";
import { gameAt, machineOf, pictureOf } from "./machines";
import type { Palette } from "./palette";
import { drawSigns } from "./signs";

/** The size things have at the end wall, where 1 is their size in the first row. */
const END = 0.2;
const TILE = 46;
/** The rows of machines behind the first one, and how much of each the distance leaves. */
const ROWS = [
  { scale: 0.27, clear: 0.28 },
  { scale: 0.38, clear: 0.4 },
  { scale: 0.53, clear: 0.58 },
] as const;
const LAMP = { width: 30, lanes: [196, 376, 556, 736, 916, 1096, 1276, 1456] } as const;
/** The lamps of a lane, from the furthest on: its size, how much nearer each next one is, and how
    long a lamp is. */
const LANE = { from: 0.27, step: 1.52, long: 1.24 } as const;

type Corners = readonly [Point, Point, Point, Point];

/** A lamp in the ceiling: near left, near right, far right, far left. */
function drawLamp(pen: Pen, palette: Palette, corners: Corners) {
  const [nearLeft, nearRight, farRight, farLeft] = corners;
  const rows = nearLeft[1] - farLeft[1];
  for (let i = 0; i <= Math.abs(rows); i++) {
    const t = i / Math.max(1, Math.abs(rows));
    const left = Math.round(nearLeft[0] + (farLeft[0] - nearLeft[0]) * t);
    const right = Math.round(nearRight[0] + (farRight[0] - nearRight[0]) * t);
    const y = nearLeft[1] - Math.sign(rows) * i;
    box(pen, palette.lampBox, left, y, right - left, 1);
    const slant = (farLeft[0] - nearLeft[0]) / Math.max(1, Math.abs(rows));
    const tube = Math.max(1, Math.round((right - left) * 0.2), Math.ceil(Math.abs(slant)));
    for (const share of right - left > 12 ? [0.28, 0.72] : [0.5]) {
      const at = left + (right - left) * share - tube / 2;
      box(pen, palette.lamp, Math.round(at), y, tube, 1);
    }
  }
  for (const [i, from] of corners.entries()) {
    line(pen, palette.lampEdge, from, corners[(i + 1) % 4] ?? nearLeft);
  }
}

function drawCeiling(pen: Pen, palette: Palette, { center, horizon }: Hall) {
  for (let far: number = LANE.from; far < 1.4; far *= LANE.step) {
    const near = far * LANE.long;
    const at = (x: number, scale: number): Point => [
      Math.round(center + x * scale),
      Math.round(horizon * (1 - scale)),
    ];
    for (const lane of LAMP.lanes) {
      for (const [left, right] of [
        [lane, lane + LAMP.width],
        [-lane - LAMP.width, -lane],
      ] as const) {
        drawLamp(pen, palette, [at(left, near), at(right, near), at(right, far), at(left, far)]);
      }
    }
  }
}

/** The size of things at the middle of the furthest lamps. */
const LAMPS_END = LANE.from * Math.sqrt(LANE.long);

/** How brightly the nearest lamp lights a spot of the ceiling or the floor. `across` is how far
    from the middle of the hall the spot is, and `scale` the size things have there. The lamps stand
    in rows, one of them where things have the size `at`. */
function underLamp(across: number, scale: number, at: number): number {
  const [first, second] = LAMP.lanes;
  const apart = second - first;
  const lane = (Math.abs(across / scale) - first - LAMP.width / 2) / apart;
  const row = Math.log(scale / at) / Math.log(LANE.step);
  const beside = lane - Math.max(0, Math.round(lane));
  return 1.2 - Math.hypot(beside * 3.6, (row - Math.round(row)) * 2.8);
}

/** The lamps' light on the ceiling around them and, by day, on the wall and the floor. */
function drawLampLight(pen: Pen, palette: Palette, hall: Hall) {
  const { center, horizon, eye, width, base, window } = hall;
  const color = hex(palette.lampLight);
  const look = { ink: () => color, cover: palette.lampCover, stops: 2 };
  const edge = Math.round(horizon * (1 - END));
  shine(
    pen,
    { x: 0, y: 0, width, height: edge },
    { ...look, light: (x, y) => underLamp(x - center, 1 - y / horizon, LAMPS_END) },
  );
  if (palette.dark) return;
  const floor = Math.round(horizon + eye * END);
  // The floor shows between the app window and the machines, so a row of the pools lies there.
  const open = ((window.bottom + base - CABINET.height) / 2 - horizon) / eye;
  shine(
    pen,
    { x: 0, y: floor, width, height: base - floor },
    { ...look, light: (x, y) => underLamp(x - center, END + y / eye, open) },
  );
  shine(
    pen,
    { x: 0, y: edge, width, height: floor - edge },
    { ...look, light: (_, y) => 0.9 - y / (floor - edge) / 0.45 },
  );
}

/** At night each machine of the first row lights the dark behind it in its sign's colour. */
function drawGlow(pen: Pen, hall: Hall, pools: readonly Pool[]) {
  const y = Math.min(...pools.map((pool) => pool.y - pool.down));
  const area = { x: 0, y, width: hall.width, height: hall.base - y };
  const near = pools.map((pool) => ({ ...pool, y: pool.y - y }));
  shine(pen, area, { ...poolLight(near), cover: 0.42, stops: 2 });
}

/** The lit signs of the furthest row on the wall over it. */
function drawFarGlow(pen: Pen, { center, horizon, eye, width }: Hall) {
  const y = Math.round(horizon * (1 - END));
  const [{ scale }] = ROWS;
  const top = Math.round(horizon + eye * scale - CABINET.height * scale);
  const pitch = 40;
  const count = Math.ceil(width / 2 / pitch);
  const pools = Array.from({ length: count * 2 + 1 }, (_, i) => ({
    x: center + (i - count) * pitch,
    y: top - y,
    across: 26,
    down: 44,
    ink: hex(machineOf(gameAt(i)).trim.sign),
  }));
  shine(pen, { x: 0, y, width, height: top - y }, { ...poolLight(pools), cover: 0.4, stops: 2 });
}

function drawFloor(pen: Pen, palette: Palette, hall: Hall) {
  const { center, horizon, eye, width, height } = hall;
  const nearest = (height - horizon) / eye;
  const reach = Math.ceil(width / 2 / END / TILE);
  for (let i = -reach; i <= reach; i++) {
    const x = (i + 0.5) * TILE;
    const far: Point = [center + x * END, horizon + eye * END];
    line(pen, palette.tile, far, [center + x * nearest, height]);
  }
  for (let depth = 1 / nearest; depth < 1 / END; depth += 0.09) {
    box(pen, palette.tile, 0, Math.round(horizon + eye / depth), width, 1);
  }
}

/** The machines down the hall, each row paler than the one before it. */
function drawRows(pen: Pen, palette: Palette, { center, horizon, eye, width }: Hall) {
  const pictures = new Map(
    [0, 1, 2, 3, 4, 5].map((place) => [gameAt(place), pictureOf(palette, gameAt(place))]),
  );
  pen.save();
  pen.imageSmoothingEnabled = true;
  pen.imageSmoothingQuality = "high";
  for (const [row, { scale, clear }] of ROWS.entries()) {
    const pitch = (CABINET.width + 1) * scale;
    const base = Math.round(horizon + eye * scale);
    const [w, h] = [Math.round(CABINET.width * scale), Math.round(CABINET.height * scale)];
    const count = Math.ceil(width / 2 / pitch) + 1;
    for (let i = -count; i <= count; i++) {
      const picture = pictures.get(gameAt(i + row * 3));
      if (!picture) continue;
      const x = Math.round(center + i * pitch);
      pen.globalAlpha = 1;
      box(pen, palette.page, x, base - h, w, h);
      pen.globalAlpha = clear;
      pen.drawImage(picture, x, base - h, w, h);
    }
  }
  pen.restore();
}

/** The hall from its ceiling to its floor, without the first row of machines. `glow` is the light
    that row throws behind it at night. */
export function drawRoom(pen: Pen, palette: Palette, hall: Hall, glow: readonly Pool[]) {
  const { horizon, eye, width, height } = hall;
  const edge = Math.round(horizon * (1 - END));
  box(pen, palette.page, 0, 0, width, height);
  box(pen, palette.ceiling, 0, 0, width, edge);
  drawLampLight(pen, palette, hall);
  if (palette.dark) {
    drawFarGlow(pen, hall);
    drawGlow(pen, hall, glow);
  }
  drawCeiling(pen, palette, hall);
  drawFloor(pen, palette, hall);
  box(pen, palette.edge, 0, edge, width, 1);
  box(pen, palette.edge, 0, Math.round(horizon + eye * END), width, 1);
  drawRows(pen, palette, hall);
  drawSigns(pen, palette, hall, edge);
}
