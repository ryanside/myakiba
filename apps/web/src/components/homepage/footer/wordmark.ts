import type { Rgb, Surface } from "./stage";

/** Where the wordmark is cut between its letters, in the units of its 154 by 30 view box. */
const CUTS = [-2.28, 32.28, 54.84, 77.4, 99.96, 110.52, 133.08, 155.64] as const;
const UNITS = 154;
const UNITS_TALL = 30;

/** One colour for each letter of myakiba: the app's own category colours, made up to a rainbow
    with the yellow, the red and the green of the capsules above. */
export const LETTER_COLORS = [
  [238, 42, 132],
  [236, 40, 44],
  [255, 138, 0],
  [255, 207, 10],
  [22, 166, 82],
  [0, 200, 255],
  [2, 130, 215],
] as const satisfies readonly Rgb[];

/** The page's wordmark in a canvas's dots. */
export type Wordmark = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  /** One for a dot inside a letter, over the whole canvas. */
  readonly mask: Uint8Array;
  /** Where each letter's share of the width starts, and where the last one ends. */
  readonly cuts: readonly number[];
};

function ink(context: CanvasRenderingContext2D, path: Path2D) {
  context.beginPath();
  context.rect(0, 0, UNITS, UNITS_TALL);
  context.clip();
  context.fill(path);
  context.stroke(path);
}

/** Copies the footer's own wordmark, wherever the page has put it, so its shape is never redrawn.
    There is none while the page has no room for it, as when the window is being resized. */
export function readWordmark(surface: Surface, canvas: HTMLCanvasElement): Wordmark | null {
  const { width, height, dot } = surface;
  const logo = canvas.closest("footer")?.querySelector<SVGSVGElement>("a[href='/'] svg");
  const outline = logo?.querySelector("path")?.getAttribute("d");
  const sheet = document.createElement("canvas");
  sheet.width = width;
  sheet.height = height;
  const context = sheet.getContext("2d", { willReadFrequently: true });
  if (!logo || !outline || !context) return null;
  const home = canvas.getBoundingClientRect();
  const box = logo.getBoundingClientRect();
  if (box.width < 1) return null;
  const left = (box.left - home.left) / dot;
  const top = (box.top - home.top) / dot;
  const scale = box.width / dot / UNITS;
  context.setTransform(scale, 0, 0, scale, left, top);
  ink(context, new Path2D(outline));
  const { data } = context.getImageData(0, 0, width, height);
  return {
    left,
    top,
    right: left + box.width / dot,
    bottom: top + box.height / dot,
    mask: Uint8Array.from({ length: width * height }, (_, at) =>
      Number((data[at * 4 + 3] ?? 0) > 127),
    ),
    cuts: CUTS.map((cut) => left + cut * scale),
  };
}
