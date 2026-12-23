import { poolLight, shine } from "../arcade/light";
import type { Rgb } from "../arcade/light";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import type { Palette } from "./palette";

/** The light that one case throws, in the colour of its toys. */
export type CaseLight = { readonly middle: number; readonly width: number; readonly ink: Rgb };

/** Polished tiles in front of the machines, with a patch of light from each case. */
export function drawFloor(
  pen: Pen,
  palette: Palette,
  width: number,
  height: number,
  from: number,
  cases: readonly CaseLight[],
) {
  const deep = height - from;
  box(pen, palette.tile, 0, from, width, deep);
  const centre = width / 2;
  for (const row of [0.3, 0.72])
    box(pen, palette.grout, 0, from + Math.round(row * deep), width, 1);
  for (let y = 0; y < deep; y++) {
    const wide = 26 * (1 + (y / deep) * 0.5);
    const reach = Math.ceil(centre / wide);
    for (let i = -reach; i <= reach; i++) {
      box(pen, palette.grout, Math.round(centre + i * wide), from + y, 1, 1);
    }
  }
  const pools = cases.map(({ middle, width: wide, ink }) => ({
    x: middle,
    y: 0,
    across: wide * 0.56,
    down: deep * 1.05,
    ink,
  }));
  shine(
    pen,
    { x: 0, y: from, width, height: deep },
    { ...poolLight(pools), cover: palette.shine, stops: 2 },
  );
  box(pen, palette.ink, 0, from, width, 1);
}

/** How far up the wall the cases' light reaches. */
const GLOW = 28;

/** The light of the cases on the dark wall over them. */
export function drawGlow(pen: Pen, width: number, top: number, cases: readonly CaseLight[]) {
  const pools = cases.map(({ middle, width: wide, ink }) => ({
    x: middle,
    y: GLOW,
    across: wide * 0.54,
    down: GLOW * 0.9,
    ink,
  }));
  shine(
    pen,
    { x: 0, y: top - GLOW, width, height: GLOW },
    { ...poolLight(pools), cover: 0.36, stops: 2 },
  );
}
