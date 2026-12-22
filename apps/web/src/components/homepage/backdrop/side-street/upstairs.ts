import { mix } from "../arcade/palette";
import { box } from "../train/pixels";
import type { Pen } from "../train/pixels";
import { framed, letter } from "./front";
import type { Street } from "./layout";
import { MODELS, THIRD } from "./lettering";
import type { Palette } from "./palette";

const STOREY = 84;
/** How far each roof stands below the top of the app window. */
const ROOFS = [96, 44, 70, 30, 62] as const;

/** One flat's window: a frame, a curtain, and a lamp behind it for some. */
function drawPane(pen: Pen, palette: Palette, x: number, y: number, n: number) {
  const { dark, ink } = palette;
  const lit = dark && n % 5 === 2;
  const [frame, glass, cloth] = dark
    ? ["#3a3b3e", lit ? "#d9b878" : "#16181c", lit ? "#f0dcae" : "#22242a"]
    : ["#ffffff", "#9fb4c0", "#e9edef"];
  framed(pen, ink, frame, x, y, 34, 42);
  box(pen, glass, x + 3, y + 3, 28, 36);
  box(pen, cloth, x + 3, y + 3, n % 2 === 0 ? 9 : 5, 36);
  box(pen, cloth, x + (n % 3 === 0 ? 20 : 25), y + 3, n % 3 === 0 ? 11 : 6, 36);
  box(pen, frame, x + 16, y + 3, 2, 36);
  box(pen, ink, x - 2, y + 42, 38, 3);
  box(pen, frame, x - 1, y + 42, 36, 2);
}

function drawCooler(pen: Pen, palette: Palette, x: number, y: number) {
  const { ink, tone } = palette;
  framed(pen, ink, tone("#ececec", 0.72), x, y, 30, 20);
  for (let i = 4; i < 17; i += 3) box(pen, tone("#a9abae", 0.72), x + 3, y + i, 15, 1);
  box(pen, tone("#c4c6c9", 0.72), x + 21, y + 1, 1, 18);
}

/** The floors over the shops. They show beside the app window, and stop below its top. */
export function drawUpstairs(pen: Pen, palette: Palette, street: Street) {
  const { ink, dark } = palette;
  const { lots, window } = street;
  const sign = tallSignOn(street);
  const walls = dark
    ? ["#151517", "#19191b", "#141416", "#17171a"]
    : ["#f1efeb", "#e6e5e3", "#ebe7e0", "#e9eaea"];
  const hidden = (x: number, y: number) =>
    (x + 40 > window.left && x < window.right + 6) ||
    (sign !== undefined && x + 40 > sign.x && x < sign.x + sign.w + 6 && y + 70 > sign.y);
  for (const [i, { shop, x }] of lots.entries()) {
    const high = window.top + (ROOFS[i % ROOFS.length] ?? 0);
    const wall = walls[i % walls.length] ?? "";
    box(pen, ink, x, high, shop.width, window.bottom - high);
    box(pen, wall, x + 1, high + 1, shop.width - 2, window.bottom - high - 1);
    box(pen, mix(wall, "#808080", 0.3), x + 1, high + 1, shop.width - 2, 4);
    box(pen, ink, x - 2, high, shop.width + 4, 3);
    const count = Math.max(1, Math.floor(shop.width / 62));
    const pitch = shop.width / count;
    for (let floor = 0, y = window.bottom - 66; y > high + 12; floor++, y -= STOREY) {
      box(pen, mix(wall, "#808080", 0.22), x + 1, y + 56, shop.width - 2, 1);
      for (let n = 0; n < count; n++) {
        const left = Math.round(x + pitch * (n + 0.5) - 17);
        if (hidden(left, y)) continue;
        drawPane(pen, palette, left, y, floor * 3 + n + i);
        if ((n + floor) % 3 === 1) drawCooler(pen, palette, left + 2, y + 47);
      }
    }
  }
}

const SIGN = { width: 48, height: 128 } as const;

function tallSignOn({ window, width }: Street) {
  const x = window.right + 14;
  const y = window.bottom - SIGN.height - 34;
  return x + SIGN.width + 6 > width ? undefined : { x, y, w: SIGN.width, h: SIGN.height };
}

/** The kit shop's own sign, on the wall beside the app window where there is room for one. */
export function drawTallSign(pen: Pen, palette: Palette, street: Street) {
  const sign = tallSignOn(street);
  if (!sign) return;
  const { x, y } = sign;
  const { window } = street;
  const { ink } = palette;
  for (const at of [y + 16, y + SIGN.height - 20]) {
    box(pen, ink, window.right, at, 16, 5);
    box(pen, palette.tone("#b9bcc1", 0.5), window.right, at + 1, 15, 3);
  }
  framed(pen, ink, "#fffefa", x, y, SIGN.width, SIGN.height);
  box(pen, ink, x, y + SIGN.height - 34, SIGN.width, 1);
  box(pen, "#1f5fd0", x + 1, y + SIGN.height - 33, SIGN.width - 2, 32);
  letter(pen, "#141414", MODELS, x + SIGN.width / 2, y + 47);
  letter(pen, "#ffffff", THIRD, x + SIGN.width / 2, y + SIGN.height - 17);
}

/** The wires, from pole to pole across the top. On a phone they would run through the heading. */
export function drawWires(pen: Pen, palette: Palette, { poles, width }: Street) {
  if (width < 300) return;
  const color = palette.dark ? "#2c2c2e" : "#b4b4b4";
  for (const [i, from] of poles.entries()) {
    const to = poles[i + 1];
    if (to === undefined) return;
    for (const [y, sag] of [
      [12, 13],
      [16, 17],
      [27, 12],
    ] as const) {
      for (let x = Math.max(0, from); x < Math.min(width, to); x++) {
        const t = (x - from) / (to - from);
        box(pen, color, x, Math.round(y + 4 * sag * t * (1 - t)), 1, 1);
      }
    }
  }
}

/** The ledge between the shops and the flats. It shows beside the app window. */
export function drawLedge(pen: Pen, palette: Palette, { lots, window }: Street) {
  const y = window.bottom - 6;
  for (const { shop, x } of lots) {
    box(pen, palette.ink, x - 1, y - 1, shop.width + 2, 9);
    box(pen, palette.tone("#dcdad5", 0.74), x, y, shop.width, 3);
    box(pen, palette.tone("#b3b0a9", 0.74), x, y + 3, shop.width, 4);
  }
}

/** A concrete pole at the kerb, in front of everyone who passes. */
export function drawPole(pen: Pen, palette: Palette, { kerb, window }: Street, x: number) {
  const { ink, tone } = palette;
  const foot = kerb - 2;
  box(pen, ink, x - 7, 5, 14, foot - 5);
  box(pen, tone("#c9c6bf", 0.72), x - 6, 6, 12, foot - 6);
  box(pen, tone("#aaa69e", 0.72), x + 2, 6, 4, foot - 6);
  for (const y of [14, 26]) {
    box(pen, ink, x - 26, y, 52, 4);
    box(pen, tone("#9b9da1", 0.72), x - 25, y + 1, 50, 2);
    for (const dx of [-23, -12, 10, 21]) box(pen, ink, x + dx, y - 4, 3, 4);
  }
  const can = { x: x - 29, y: window.top + 24 };
  framed(pen, ink, tone("#c4c6c9", 0.72), can.x, can.y, 22, 38);
  box(pen, tone("#97999d", 0.72), can.x + 15, can.y + 1, 6, 36);
  for (const dx of [3, 12]) box(pen, ink, can.x + dx, can.y - 5, 3, 5);
  for (let band = foot - 58; band < foot - 30; band += 8) {
    box(pen, tone("#ffd400", 0.4), x - 6, band, 12, 4);
    box(pen, tone("#1c1c1c", 0.4), x - 6, band + 4, 12, 4);
  }
}
