import type { Field } from "../effect/settle";
import { shine } from "./arcade/light";
import { SUN } from "./crossing/street";
import { GOLD, TEAL, layLamps } from "./lamps";
import type { Rgb } from "./side-street/shine";
import { box, sheet } from "./train/pixels";
import type { Pen } from "./train/pixels";

/** The app window, in a scene's own dots. */
export type AppWindow = {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
};

/** A page with less room than this beside the app window shows nothing there. */
const ROOM = 20;
export const hasFlank = ({ left }: AppWindow) => left >= ROOM;

/** How high things stand beside the window: as high as the crossing that runs behind it. */
export const flankTop = ({ top, bottom }: AppWindow) => Math.round(top + (bottom - top) * 0.44);

const WALLS = {
  light: { wall: "#eeeeee", roof: "#dedede", pane: "#fafafa" },
  dark: { wall: "#1b1b1b", roof: "#282828", pane: "#262626" },
} as const;
/** Each house from the window outwards: its width, and its height next to the tallest. */
const HOUSES = [
  [44, 1],
  [34, 0.8],
  [40, 0.92],
  [30, 0.74],
] as const;
const PANE = { width: 5, height: 6, across: 10, down: 13 } as const;

/** Plain houses that stand behind the app window and show on both sides of it, the same on each. */
export function drawHouses(
  pen: Pen,
  dark: boolean,
  window: AppWindow,
  { width, foot, grain }: { readonly width: number; readonly foot: number; readonly grain: number },
) {
  if (!hasFlank(window)) return;
  const inks = WALLS[dark ? "dark" : "light"];
  const tall = foot - flankTop(window);
  for (const side of [-1, 1] as const) {
    let out = -10 * grain;
    for (let i = 0; out < width / 2; i++) {
      const [wide, share] = HOUSES[i % HOUSES.length] ?? HOUSES[0];
      const [w, h] = [wide * grain, Math.round(tall * share)];
      const x = side < 0 ? window.left - out - w : window.right + out;
      box(pen, inks.wall, x, foot - h, w - grain, h);
      box(pen, inks.roof, x, foot - h, w - grain, grain);
      const columns = Math.floor((wide - 5) / PANE.across);
      const inset = Math.round((wide - 1 - columns * PANE.across + PANE.across - PANE.width) / 2);
      for (let y = foot - h + 8 * grain; y < foot; y += PANE.down * grain) {
        for (let n = 0; n < columns; n++) {
          const pane = x + (inset + n * PANE.across) * grain;
          box(pen, inks.pane, pane, y, PANE.width * grain, PANE.height * grain);
        }
      }
      out += w;
    }
  }
}

/** Takes the colour out of a picture and sinks it into the page. */
export function faded(picture: HTMLCanvasElement, dark: boolean): HTMLCanvasElement {
  const pen = sheet(picture.width, picture.height);
  pen.drawImage(picture, 0, 0);
  pen.globalCompositeOperation = "saturation";
  box(pen, "#808080", 0, 0, picture.width, picture.height);
  pen.globalCompositeOperation = "destination-in";
  pen.drawImage(picture, 0, 0);
  pen.globalCompositeOperation = "source-atop";
  pen.globalAlpha = dark ? 0.87 : 0.84;
  box(pen, dark ? "#0f0f0f" : "#f4f4f4", 0, 0, picture.width, picture.height);
  return pen.canvas;
}

/** Weaker than on the road, since it lies right beside what the app shows. */
const dim = ([r, g, b]: Rgb): Rgb => [r * 0.62, g * 0.62, b * 0.62];

/** How tall the window stands over what is behind it, with its shade's fade, and the shade's depth. */
const STANDS = 75;
const SHADE = 0.16;

/** Lights what stands beside the window, in the crossing's own light: a shop out of sight at each
    edge of the page by night, and the window's shade by day. */
export function lightFlank(pen: Pen, dark: boolean, window: AppWindow, width: number) {
  if (!hasFlank(window)) return;
  const { left, right, top, bottom } = window;
  const h = Math.min(pen.canvas.height, bottom + STANDS) - top;
  if (dark) {
    const reach = width * 0.19;
    const y = top + (bottom - top) * 0.6;
    layLamps(pen, { x: 0, y: top, w: width, h }, [
      { x: -reach * 0.17, y, reach, color: dim(TEAL) },
      { x: width + reach * 0.17, y, reach, color: dim(GOLD) },
    ]);
    return;
  }
  const [fallX, fallY] = [STANDS * SUN.x, STANDS * SUN.y];
  const shade: Field = (x, y) => {
    const near = Math.max(0, (x - right + 2) / fallX, (y + top - bottom + 2) / fallY);
    const far = Math.min((x - left) / fallX, y / fallY);
    return far < near ? 0 : Math.min(1, (far - near) * 4) * (1 - near) * 1.4;
  };
  pen.save();
  pen.globalCompositeOperation = "source-atop";
  shine(
    pen,
    { x: 0, y: top, width, height: h },
    { light: shade, cover: SHADE, ink: () => [0, 0, 0] },
  );
  pen.restore();
}
