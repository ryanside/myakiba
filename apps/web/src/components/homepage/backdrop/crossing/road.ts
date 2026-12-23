import { lampsOver, shadeOver } from "./light";
import type { Rgb, Theme } from "./sprite";
import { TILT } from "./street";
import type { Crosswalk, Street } from "./street";

const along = (walk: Crosswalk, x: number, y: number) =>
  (x - walk.x) * walk.alongX + ((y - walk.y) / TILT) * walk.alongY;

const across = (walk: Crosswalk, x: number, y: number) =>
  ((y - walk.y) / TILT) * walk.alongX - (x - walk.x) * walk.alongY;

const PAINT = { light: 232, dark: 34 } as const satisfies Record<Theme, number>;
const ASPHALT = { light: 255, dark: 10 } as const satisfies Record<Theme, number>;

type Stroke = readonly (readonly [number, number])[];

/** アキバ, Akiba, in strokes. Each letter fills a box one wide and one tall. */
const AKIBA: readonly (readonly Stroke[])[] = [
  [
    [
      [0.08, 0.12],
      [0.92, 0.12],
      [0.6, 0.48],
    ],
    [
      [0.48, 0.34],
      [0.44, 0.64],
      [0.2, 0.94],
    ],
  ],
  [
    [
      [0.14, 0.32],
      [0.84, 0.22],
    ],
    [
      [0.06, 0.64],
      [0.94, 0.52],
    ],
    [
      [0.42, 0.04],
      [0.6, 0.98],
    ],
  ],
  [
    [
      [0.3, 0.24],
      [0.24, 0.58],
      [0.05, 0.9],
    ],
    [
      [0.6, 0.24],
      [0.8, 0.56],
      [0.95, 0.9],
    ],
    [
      [0.72, 0],
      [0.8, 0.15],
    ],
    [
      [0.92, -0.06],
      [1, 0.09],
    ],
  ],
];

function gapTo(stroke: Stroke, x: number, y: number): number {
  let nearest = Number.POSITIVE_INFINITY;
  stroke.forEach(([bx, by], i) => {
    const [ax, ay] = stroke[i - 1] ?? [bx, by];
    const span = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = span === 0 ? 0 : ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / span;
    const at = Math.max(0, Math.min(1, t));
    nearest = Math.min(nearest, Math.hypot(x - ax - (bx - ax) * at, y - ay - (by - ay) * at));
  });
  return nearest;
}

function onName(name: Street["name"], x: number, y: number): boolean {
  const pitch = 1.28;
  const right = (x - name.x) / name.size + (AKIBA.length * pitch) / 2;
  const down = (y - name.y) / (name.size * TILT) + 0.5;
  if (right < 0 || down < -0.2 || down > 1.2) return false;
  const letter = AKIBA[Math.floor(right / pitch)];
  const inLetter = (right % pitch) - (pitch - 1) / 2;
  return letter?.some((stroke) => gapTo(stroke, inLetter, down) < 0.088) ?? false;
}

const onBar = (bars: Street["bars"], x: number, y: number) =>
  bars.some(({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom);

/** Paints the road, its zebra crossings and the light on it, one art pixel at a time. */
export function paintRoad(canvas: HTMLCanvasElement, street: Street, theme: Theme): void {
  const { scale } = street;
  const width = Math.ceil(street.width / scale);
  const height = Math.ceil(street.height / scale);
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const image = context.createImageData(width, height);
  const stripe = 15 * scale;
  const inLight: (tone: number, column: number, row: number) => Rgb =
    theme === "dark" ? lampsOver(street) : shadeOver(street);
  for (let row = 0; row < height; row++) {
    for (let column = 0; column < width; column++) {
      const x = (column + 0.5) * scale;
      const y = (row + 0.5) * scale;
      const walk = street.crosswalks.find((one) => Math.abs(across(one, x, y)) <= one.half);
      const striped = walk && (along(walk, x, y) + 999.5 * stripe) % (stripe * 2) < stripe;
      const painted = striped || (!walk && onName(street.name, x, y)) || onBar(street.bars, x, y);
      const tone = (painted ? PAINT : ASPHALT)[theme];
      image.data.set([...inLight(tone, column, row), 255], (row * width + column) * 4);
    }
  }
  context.putImageData(image, 0, 0);
}
