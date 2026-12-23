import { pack } from "@/components/homepage/dither";
import { isGlass } from "@/components/homepage/effect/cells";
import { blockAt, effectNow, middleOf, settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import { between, CORNER, Lights } from "./place";
import type { Rgb, Theme } from "./place";

/** The signs that stand against the sky, and how strong their light is: left, top, right, bottom. */
const SIGNS = [
  { box: [178, 97, 222, 130], color: [255, 176, 32], power: 0.66 },
  { box: [210, 116, 237, 150], color: [255, 90, 128], power: 0.5 },
  { box: [162, 122, 178, 147], color: [240, 40, 28], power: 0.5 },
  { box: [316, 95, 330, 131], color: [42, 92, 255], power: 0.62 },
  { box: [404, 119, 430, 152], color: [255, 42, 32], power: 0.66 },
  { box: [140, 132, 152, 150], color: [48, 201, 138], power: 0.4 },
] as const;

/** How far a sign's light reaches, in dots. */
const REACH = 11;

const PAGE: Rgb = [10, 10, 10];
/** What the whole town's light makes of the night over its roofs. Lamps and stripes would show it as
    a mesh behind the words, so they go without. */
const HAZE: Rgb = [40, 40, 45];
const DAY: readonly Rgb[] = [
  [255, 255, 255],
  [222, 240, 255],
  [176, 217, 251],
  [122, 190, 246],
];

function signLight(): Lights {
  const lights = new Lights(CORNER.width, CORNER.kerb.dark);
  const far = REACH * 3;
  for (const { box, color, power } of SIGNS) {
    const [left, top, right, bottom] = box;
    for (let y = Math.max(0, top - far); y < bottom + far; y++) {
      for (let x = left - far; x < Math.min(CORNER.width, right + far); x++) {
        const across = Math.max(left - x, x - right, 0);
        const down = Math.max(top - y, y - bottom, 0);
        const level = power * Math.exp(-((Math.hypot(across, down) / REACH) ** 1.3));
        if (level > 0.02) lights.add(x, y, color, level);
      }
    }
  }
  return lights;
}

/** How far down the sky a dot is. The town pushes it up in one wide curve. */
function height(x: number, y: number): number {
  const at = x / CORNER.width - 0.5;
  return y + 18 * Math.exp(-((at / 0.3) ** 2)) + 3 * Math.sin(at * 9);
}

const haze: Field = (x, y) => (height(x, y) - 84) / 170;
const deep: Field = (x, y) => (height(x, y) - 84) / 130;

type Draw = (x: number, y: number) => Rgb;

function night(): Draw {
  const signs = signLight();
  const light: Field = (x, y) => signs.level(x, y);
  const top = isGlass(effectNow()) ? PAGE : HAZE;
  return (x, y) => {
    const sky = between(PAGE, top, settle(haze, x, y));
    const level = settle(light, x, y);
    if (level === 0) return sky;
    const block = blockAt(light, x, y);
    return between(sky, signs.color(middleOf(x, block), middleOf(y, block)), level);
  };
}

const day: Draw = (x, y) => {
  const at = settle(deep, x, y, DAY.length - 1) * (DAY.length - 1);
  const from = Math.min(DAY.length - 2, Math.floor(at));
  return between(DAY[from] ?? PAGE, DAY[from + 1] ?? PAGE, at - from);
};

/** The sky behind the town: white to blue by day, black with the signs' own light by night. */
export function paintSky(theme: Theme): ImageData {
  const sky = new ImageData(CORNER.width, CORNER.kerb[theme]);
  const pixels = new Uint32Array(sky.data.buffer);
  const draw = theme === "dark" ? night() : day;
  for (let at = 0; at < pixels.length; at++) {
    const [r, g, b] = draw(at % CORNER.width, Math.floor(at / CORNER.width));
    pixels[at] = pack(Math.round(r), Math.round(g), Math.round(b), 255);
  }
  return sky;
}
