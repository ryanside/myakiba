import { box, line } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import type { Palette } from "./palette";

/** From the claw's rail end down to its closed tips. */
export const CLAW = { tall: 34 } as const;

/** A thick line with hard steps. */
function rod(pen: Pen, palette: Palette, points: readonly Point[]) {
  for (const [grow, color] of [
    [1, palette.shell],
    [0, palette.steel],
  ] as const) {
    for (const [i, to] of points.entries()) {
      const from = points[i - 1];
      if (!from) continue;
      for (let dx = -grow; dx <= grow + 1; dx++) {
        for (let dy = -grow; dy <= grow; dy++) {
          line(pen, color, [from[0] + dx, from[1] + dy], [to[0] + dx, to[1] + dy]);
        }
      }
    }
  }
}

/** One arm: out from the shoulder, down at the elbow, and in to its paddle. */
function arm(pen: Pen, palette: Palette, x: number, y: number, way: 1 | -1, open: number) {
  const out = (angle: number, length: number): Point => [
    Math.sin(angle) * length * way,
    Math.cos(angle) * length,
  ];
  const spread = 0.42 + open * 0.62;
  const [ex, ey] = out(spread, 12);
  const [tx, ty] = out(spread - 0.95, 11);
  const elbow: Point = [x + ex, y + ey];
  const tip: Point = [elbow[0] + tx, elbow[1] + ty];
  const [px, py] = out(spread - 1.7, 4);
  rod(pen, palette, [[x, y], elbow, tip, [tip[0] + px, tip[1] + py]]);
}

/** The post a claw hangs from, out of its carriage on the rail. */
export function drawPost(pen: Pen, palette: Palette, x: number, rail: number, y: number) {
  const shell = palette.shell;
  box(pen, shell, x - 3, rail, 7, y - rail + 1);
  box(pen, palette.steel, x - 2, rail, 5, y - rail);
  box(pen, "#ffffff", x - 1, rail, 1, y - rail);
  box(pen, palette.steelShade, x + 2, rail, 1, y - rail);
  for (let i = 0; i < y - rail + 4; i++) {
    const across =
      x + 7 + (i % 4 < 2 ? 0 : 1) + Math.round(Math.sin((i / (y - rail + 4)) * Math.PI) * 5);
    box(pen, palette.steelShade, across, rail + i, 2, 1);
  }
  box(pen, shell, x - 9, rail - 3, 19, 8);
  box(pen, "#ffffff", x - 8, rail - 2, 17, 6);
  box(pen, palette.steel, x - 8, rail + 2, 17, 2);
}

/** The white two-armed head everyone in Japan knows. `y` is the top of its shell. */
export function drawClaw(pen: Pen, palette: Palette, x: number, y: number, open: number) {
  const shell = palette.shell;
  arm(pen, palette, x - 9, y + 10, -1, open);
  arm(pen, palette, x + 9, y + 10, 1, open);
  const rows = [10, 13, 14, 15, 15, 15, 15, 15, 15, 14, 13, 11, 8];
  for (const [i, half] of rows.entries()) {
    box(pen, shell, x - half, y + i, half * 2 + 1, 1);
    if (i === 0 || i === rows.length - 1) continue;
    box(pen, i > 8 ? palette.steel : "#ffffff", x - half + 1, y + i, half * 2 - 1, 1);
  }
  box(pen, "#222222", x - 8, y + 3, 17, 5);
  box(pen, "#ff4f93", x - 6, y + 5, 3, 1);
  box(pen, "#ffd92e", x - 1, y + 5, 3, 1);
  box(pen, "#54d6b8", x + 4, y + 5, 3, 1);
}

/** The older kind: three steel fingers on a hub. */
export function drawFingers(pen: Pen, palette: Palette, x: number, y: number) {
  const shell = palette.shell;
  rod(pen, palette, [
    [x, y + 6],
    [x, y + 15],
    [x, y + 24],
  ]);
  rod(pen, palette, [
    [x - 4, y + 5],
    [x - 13, y + 12],
    [x - 11, y + 21],
    [x - 6, y + 25],
  ]);
  rod(pen, palette, [
    [x + 4, y + 5],
    [x + 13, y + 12],
    [x + 11, y + 21],
    [x + 6, y + 25],
  ]);
  box(pen, shell, x - 6, y, 13, 9);
  box(pen, palette.steel, x - 5, y + 1, 11, 7);
  box(pen, "#ffffff", x - 5, y + 1, 11, 2);
  box(pen, "#e8302a", x - 5, y + 5, 11, 2);
}
