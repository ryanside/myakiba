import type { Effect } from "./settle";

type Ink = readonly [r: number, g: number, b: number, a: number];
type Theme = "light" | "dark";

/** One dot's pattern, repeated over a picture, and how it is laid on it. It leaves the bare page as
    it is, so only what a scene draws becomes lamps or stripes. */
export type Cell = {
  readonly tile: HTMLCanvasElement;
  readonly blend: "source-over" | "multiply" | "color-burn";
};

/** An effect that draws each dot as something other than a square. */
export type Glass = Extract<Effect, "led" | "screen">;

export const isGlass = (effect: Effect): effect is Glass => effect === "led" || effect === "screen";

function tileOf(size: number, ink: (x: number, y: number) => Ink): HTMLCanvasElement {
  const tile = document.createElement("canvas");
  tile.width = size;
  tile.height = size;
  const pen = tile.getContext("2d");
  if (!pen) return tile;
  const frame = new ImageData(size, size);
  for (let at = 0; at < size * size; at++) {
    const [r, g, b, a] = ink(at % size, Math.floor(at / size));
    frame.data.set([r, g, b, Math.round(a * 255)], at * 4);
  }
  pen.putImageData(frame, 0, 0);
  return tile;
}

/** Round lamps on a board of the page's own colour. */
function lamps(size: number, theme: Theme): Cell {
  const gap = Math.max(1, Math.round(size / 6));
  const radius = (size - gap) / 2;
  const inLamp = (x: number, y: number) =>
    Math.hypot(x + 0.5 - radius, y + 0.5 - radius) <= radius + 0.25;
  const board: Ink = theme === "dark" ? [10, 10, 10, size < 6 ? 0.4 : 0.58] : [255, 255, 255, 0.36];
  return {
    tile: tileOf(size, (x, y) => (inLamp(x, y) ? [0, 0, 0, 0] : board)),
    blend: "source-over",
  };
}

/** How much of a pixel's width lies in this third of the dot. */
function inThird(x: number, size: number, third: number): number {
  const wide = size / 3;
  return Math.max(0, Math.min(x + 1, (third + 1) * wide) - Math.max(x, third * wide));
}

/** Every dot as a monitor makes it: a red, a green and a blue stripe, over a dark line. Each stripe
    lets some of the other two colours through, or the picture would be a third as bright. By day the
    stripes burn in, which leaves white as it is. */
function stripes(size: number, theme: Theme): Cell {
  const [leak, seam] = theme === "dark" ? [138, 0.7] : [214, 0.95];
  const ink = (x: number, y: number): Ink => {
    const dim = size > 3 && y === size - 1 ? seam : 1;
    const [r = 0, g = 0, b = 0] = [0, 1, 2].map(
      (c) => (leak + (255 - leak) * inThird(x, size, c)) * dim,
    );
    return [r, g, b, 1];
  };
  return { tile: tileOf(size, ink), blend: theme === "dark" ? "multiply" : "color-burn" };
}

const made = new Map<string, Cell>();

/** The pattern that turns square dots into this effect's own. `size` is one dot in the screen's
    own pixels. */
export function cellFor(effect: Glass, size: number, theme: Theme): Cell {
  const key = `${effect} ${size} ${theme}`;
  const known = made.get(key);
  if (known) return known;
  const cell = effect === "led" ? lamps(size, theme) : stripes(size, theme);
  made.set(key, cell);
  return cell;
}

export const themeNow = (): Theme =>
  document.documentElement.classList.contains("dark") ? "dark" : "light";

/** The theme a picture is drawn in: its section's own tone, or the page's. */
export function toneOf(picture: HTMLElement): Theme {
  const tone = picture.closest<HTMLElement>("[data-tone]")?.dataset.tone;
  return tone === "light" || tone === "dark" ? tone : themeNow();
}
