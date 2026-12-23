import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { oval } from "./draw";
import type { Street } from "./layout";
import type { Palette } from "./palette";
import { shadeRoad } from "./sun";

const DAY = {
  slab: "#d3d0ca",
  joint: "#b7b3ac",
  kerb: "#efece6",
  kerbSide: "#a6a29b",
  gutter: "#5f6064",
  asphalt: "#75767a",
  paint: "#f2f1ec",
  iron: "#5e5f63",
  ironLight: "#7e8084",
} as const;

const NIGHT = {
  slab: "#6d6b67",
  joint: "#4d4b48",
  kerb: "#7d7a75",
  kerbSide: "#45433f",
  gutter: "#1f2022",
  asphalt: "#303236",
  paint: "#5d5b57",
  iron: "#26272a",
  ironLight: "#4a4c50",
} as const;

/** A drain's iron lid, with raised bars. */
function drawLid(pen: Pen, color: string, light: string, x: number, y: number) {
  oval(pen, light, x, y, 20, 6.4);
  oval(pen, color, x, y, 18.6, 5.4);
  for (const [dy, half] of [
    [-3, 11],
    [-1, 15],
    [1, 15],
    [3, 11],
  ] as const) {
    for (let dx = -half; dx < half; dx += 6)
      box(pen, light, x + dx + (dy > 0 ? 2 : 0), y + dy, 4, 1);
  }
}

export function drawGround(pen: Pen, palette: Palette, street: Street) {
  const { width, height, foot, kerb, road, looker } = street;
  const inks = palette.dark ? NIGHT : DAY;
  box(pen, inks.slab, 0, foot, width, kerb - foot);
  const middle = Math.round(width / 2);
  for (const [y, shift] of [
    [foot + 8, 0],
    [kerb, 13],
  ] as const) {
    const from = y === kerb ? foot + 9 : foot;
    for (let x = (middle % 26) - 26 + shift; x < width; x += 26) {
      const lean = Math.round((x - middle) / 90);
      box(pen, inks.joint, x + lean, from, 1, y - from);
    }
    if (y !== kerb) box(pen, inks.joint, 0, y, width, 1);
  }
  box(pen, palette.ink, 0, foot, width, 1);
  box(pen, inks.kerb, 0, kerb, width, 2);
  box(pen, inks.kerbSide, 0, kerb + 2, width, road - kerb - 2);
  for (let x = (middle % 58) - 58; x < width; x += 58)
    box(pen, palette.ink, x, kerb, 1, road - kerb);
  box(pen, inks.asphalt, 0, road, width, height - road);
  box(pen, inks.gutter, 0, road, width, 2);
  box(pen, inks.paint, 0, road + 11, width, 3);
  drawLid(pen, inks.iron, inks.ironLight, looker + 74, road + 25);
  if (!palette.dark) shadeRoad(pen, street);
}
