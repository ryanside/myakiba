import { box, sheet } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { CABINET } from "./cabinet";
import { floorAt } from "./layout";
import type { Hall } from "./layout";
import { gameAt, machineOf, screenOf } from "./machines";
import type { GameName } from "./machines";
import { PALETTE, SPILL, mix } from "./palette";

/** The rows behind the first one: how large things are there, and how much of their light is left. */
const ROWS = [
  { scale: 0.19, dim: 0.42 },
  { scale: 0.31, dim: 0.3 },
  { scale: 0.52, dim: 0.16 },
] as const;

/** A cabinet as small as the distance makes it, drawn anew in whole dots so that it stays sharp. */
function drawSmall(name: GameName, scale: number, dim: number): HTMLCanvasElement {
  const at = (size: number) => Math.round(size * scale);
  const [width, height] = [at(CABINET.width), at(CABINET.height)];
  const pen = sheet(width, height);
  const { trim } = machineOf(name);
  const [bright, plain, shade, deep] = PALETTE.shell;
  const [shoulder, panel, door] = [at(16), at(60), at(73)];
  box(pen, PALETTE.ink, 1, 0, width - 2, height);
  box(pen, PALETTE.ink, 0, panel, width, door - panel);
  box(pen, bright, at(6), 0, width - at(6) * 2, 1);
  box(pen, plain, 1, 1, width - 2, panel - 1);
  box(pen, shade, width - 2, 1, 1, panel - 1);
  box(pen, trim.sign, at(8), at(4), width - at(8) * 2, Math.max(2, at(10)));
  if (scale > 0.4) box(pen, mix(trim.sign, "#ffffff", 0.6), at(20), at(7), at(14), 2);
  const [side, tall] = [at(5), panel - shoulder - 1];
  box(pen, PALETTE.glass, side, shoulder, width - side * 2, tall);
  pen.imageSmoothingQuality = "high";
  const picture = screenOf(name);
  const [w, h] = [at(picture.width * 1.04), at(picture.height * 1.04)];
  pen.drawImage(picture, Math.round((width - w) / 2), shoulder + Math.round((tall - h) / 2), w, h);
  box(pen, mix(bright, trim.light, SPILL), 0, panel, width, door - panel - 1);
  box(pen, PALETTE.glass, 1, panel, width - 2, Math.max(1, at(7)));
  for (const [x, color] of [
    [9, "#19c37d"],
    [18, "#19c37d"],
    [26, "#ffd21f"],
    [36, "#ff5c9e"],
    [43, "#ff5c9e"],
  ] as const) {
    if (scale > 0.4) box(pen, color, at(x), panel + 1, 2, 1);
  }
  box(pen, plain, 2, door, width - 4, height - door - 1);
  box(pen, deep, 2, door, width - 4, 1);
  if (scale > 0.4) box(pen, shade, at(30), door + 3, at(15), at(12));
  pen.globalCompositeOperation = "source-atop";
  pen.globalAlpha = dim;
  box(pen, "#000000", 0, 0, width, height);
  return pen.canvas;
}

/** The machines down the hall, row behind row on the same floor. The nearest of them stand no further
    forward than the app window ends, or their feet would stick out under it. */
export function drawRows(pen: Pen, hall: Hall) {
  const { center, horizon, base, width, window } = hall;
  const fit = Math.min(1, (window.bottom - 4 - horizon) / (base - horizon) / ROWS[2].scale);
  for (const [row, { scale: full, dim }] of ROWS.entries()) {
    const scale = full * fit;
    const pictures = new Map(
      [0, 1, 2, 3, 4, 5].map((n) => [gameAt(n), drawSmall(gameAt(n), scale, dim)]),
    );
    const pitch = (CABINET.width + 2) * scale;
    const foot = Math.round(floorAt(hall, scale));
    const count = Math.ceil(width / 2 / pitch) + 1;
    for (let i = -count; i <= count; i++) {
      const picture = pictures.get(gameAt(i + row * 3));
      if (!picture) continue;
      pen.drawImage(picture, Math.round(center + (i - 0.5) * pitch), foot - picture.height);
    }
  }
}
