import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import type { Pen } from "../train/pixels";
import type { Street } from "./layout";
import type { Part, Rgb } from "./shine";

/** What the sun and the shade leave of a thing's own colour. */
type Day = { readonly sun: Rgb; readonly shade: Rgb };

const ON_WALLS: Day = { sun: [1.04, 1.02, 0.95], shade: [0.83, 0.83, 0.825] };
const ON_ROAD: Day = { sun: [1.2, 1.19, 1.15], shade: [0.72, 0.72, 0.73] };

/** Lays sun and shade over what is painted in a part of the street. */
function layDay(pen: Pen, { x: left, y: top, w, h }: Part, shade: Field, day: Day) {
  if (w < 1 || h < 1) return;
  const image = pen.getImageData(left, top, w, h);
  const { data } = image;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const level = settle(shade, left + x, top + y);
      const i = (y * w + x) * 4;
      for (const c of [0, 1, 2] as const)
        data[i + c] = (data[i + c] ?? 0) * (day.sun[c] + (day.shade[c] - day.sun[c]) * level);
    }
  }
  pen.putImageData(image, left, top);
}

/** How far down the walls the shade takes to close, and how much it falls for each dot across. */
const SOFT = 150;
const FALL = 0.5;

/** The houses to the left stand between the walls and the sun: their shade climbs from below. */
export function shadeWall(pen: Pen, { window }: Street, wall: Part) {
  const from = wall.x < window.left ? 0 : window.right;
  const start = window.top + (window.bottom - window.top) * 0.36;
  layDay(pen, wall, (x, y) => (y - start - (x - from) * FALL) / SOFT, ON_WALLS);
}

const ROOFS = [0.62, 0.4, 0.74, 0.5, 0.84, 0.36, 0.58] as const;

/** The roofs across the road, in their own soft shade on the asphalt. */
export function shadeRoad(pen: Pen, { width, height, road }: Street) {
  const deep = height - road;
  const soft = deep * 0.55;
  const houses: { from: number; to: number; high: number }[] = [];
  let from = Math.round(width / 2) - 380;
  while (from > 0) from -= 7 * 118;
  for (let i = 0; from < width; i++) {
    const to = from + 84 + ((i * 37) % 68);
    houses.push({ from, to, high: deep * (ROOFS[i % ROOFS.length] ?? 0.5) + soft * 0.5 });
    from = to;
  }
  const shade: Field = (x, y) => {
    const up = height - y;
    const across = x - up * 0.7;
    return houses.reduce((most, house) => {
      const beside = Math.max(0, house.from - across, across - house.to);
      return Math.max(most, (house.high - up - beside * 0.8) / soft);
    }, 0);
  };
  layDay(pen, { x: 0, y: road + 2, w: width, h: deep - 2 }, shade, ON_ROAD);
}
