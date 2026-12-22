import { box, line } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { CABINET } from "./cabinet";
import type { Hall } from "./layout";
import { gameAt, pictureOf } from "./machines";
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
  for (let far = 0.27; far < 1.4; far *= 1.52) {
    const near = far * 1.24;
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

/** The hall from its ceiling to its floor, without the first row of machines. */
export function drawRoom(pen: Pen, palette: Palette, hall: Hall) {
  const { horizon, eye, width, height } = hall;
  box(pen, palette.page, 0, 0, width, height);
  box(pen, palette.ceiling, 0, 0, width, Math.round(horizon * (1 - END)));
  drawCeiling(pen, palette, hall);
  drawFloor(pen, palette, hall);
  box(pen, palette.edge, 0, Math.round(horizon * (1 - END)), width, 1);
  box(pen, palette.edge, 0, Math.round(horizon + eye * END), width, 1);
  drawRows(pen, palette, hall);
  drawSigns(pen, palette, hall, Math.round(horizon * (1 - END)));
}
