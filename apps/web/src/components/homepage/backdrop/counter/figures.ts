import {
  FRINGE,
  PARTED,
  IDOL,
  KNIGHT,
  MAGE,
  TWIN_BACK,
  LONG_BACK,
  HAT,
  STAFF,
  SWORD,
  CAPE,
  MIC,
  RIBBON,
  EARS,
  CHIBI,
  MECHA,
} from "./figure-art";
import { sheet, stamp } from "../train/pixels";
import type { Pen } from "../train/pixels";

type Part = { readonly rows: string; readonly x: number; readonly y: number };
type Inks = Readonly<Record<string, string>>;
type Figure = {
  readonly width: number;
  readonly height: number;
  readonly parts: readonly Part[];
  readonly inks: Inks;
};

const FACE = { s: "#ffdcc4", S: "#f0b596", p: "#ff9d95", e: "#2a1a1f", m: "#c9515a", w: "#ffffff" };

const chibi = (inks: Inks, back: readonly Part[]): Figure => ({
  width: 26,
  height: 27,
  parts: [...back, { rows: CHIBI, x: 7, y: 15 }, { rows: FRINGE, x: 7, y: 4 }],
  inks: { ...FACE, ...inks },
});

const FIGURES = {
  mage: {
    width: 28,
    height: 41,
    parts: [
      { rows: LONG_BACK, x: 5, y: 10 },
      { rows: STAFF, x: 20, y: 10 },
      { rows: MAGE, x: 3, y: 19 },
      { rows: PARTED, x: 8, y: 8 },
      { rows: HAT, x: 5, y: 0 },
    ],
    inks: {
      ...FACE,
      h: "#ff7db0",
      H: "#d94c88",
      i: "#ffc3da",
      I: "#19a7a0",
      c: "#25306f",
      C: "#171f4c",
      a: "#ffd23f",
      g: "#ffc21f",
      n: "#8a4f24",
      k: "#25306f",
      K: "#121839",
      b: "#7a3b1c",
    },
  },
  knight: {
    width: 28,
    height: 38,
    parts: [
      { rows: CAPE, x: 3, y: 15 },
      { rows: SWORD, x: 22, y: 6 },
      { rows: KNIGHT, x: 3, y: 16 },
      { rows: FRINGE, x: 8, y: 5 },
    ],
    inks: {
      ...FACE,
      h: "#ffcf4a",
      H: "#d8932a",
      i: "#fff0b0",
      I: "#1f7be0",
      c: "#1f5fd0",
      C: "#a9b6c6",
      W: "#a9b6c6",
      a: "#e8302a",
      g: "#ffb81c",
      k: "#5a3216",
      r: "#e8302a",
      R: "#a81a20",
      l: "#e9f4fb",
      L: "#9db4c4",
    },
  },
  idol: {
    width: 28,
    height: 38,
    parts: [
      { rows: TWIN_BACK, x: 1, y: 5 },
      { rows: IDOL, x: 3, y: 16 },
      { rows: MIC, x: 21, y: 14 },
      { rows: FRINGE, x: 8, y: 5 },
      { rows: RIBBON, x: 3, y: 3 },
      { rows: RIBBON, x: 19, y: 3 },
    ],
    inks: {
      ...FACE,
      h: "#ff8a1c",
      H: "#cf5a0c",
      i: "#ffc26b",
      I: "#2fae55",
      c: "#35c3f2",
      C: "#1690c4",
      W: "#bfe9f8",
      a: "#ffd23f",
      b: "#ffffff",
      k: "#2b2b2b",
      g: "#c9c9c9",
      r: "#ff4f93",
      R: "#c42566",
    },
  },
  fox: {
    width: 26,
    height: 38,
    parts: [
      { rows: LONG_BACK, x: 4, y: 7 },
      { rows: MAGE, x: 2, y: 16 },
      { rows: FRINGE, x: 7, y: 5 },
      { rows: EARS, x: 7, y: 2 },
    ],
    inks: {
      ...FACE,
      h: "#f7f3ea",
      H: "#cbbfae",
      i: "#ffffff",
      I: "#e8302a",
      c: "#e8302a",
      C: "#ad1a1f",
      a: "#ffffff",
      g: "#ffc21f",
      k: "#ffffff",
      b: "#2b2b2b",
    },
  },
  mecha: {
    width: 30,
    height: 32,
    parts: [{ rows: MECHA, x: 0, y: 0 }],
    inks: {
      w: "#f4f4f4",
      W: "#a8adb3",
      k: "#30343a",
      y: "#e8302a",
      Y: "#a81a20",
      t: "#22e0d0",
      r: "#ffc21f",
      g: "#ffc21f",
      L: "#7d8790",
    },
  },
  chibiMint: chibi(
    {
      h: "#27c08a",
      H: "#128058",
      i: "#8fe8c6",
      I: "#c9515a",
      c: "#ffffff",
      C: "#c8d2da",
      a: "#e8302a",
      k: "#25306f",
      b: "#5a3216",
    },
    [],
  ),
  chibiNavy: chibi(
    {
      h: "#2c3a78",
      H: "#161f4a",
      i: "#7f95e8",
      I: "#e0a010",
      c: "#2b2b2b",
      C: "#111111",
      a: "#ffd23f",
      k: "#e8302a",
      b: "#111111",
    },
    [{ rows: TWIN_BACK, x: 0, y: 5 }],
  ),
  chibiGold: chibi(
    {
      h: "#ffd766",
      H: "#d49a2c",
      i: "#fff4c4",
      I: "#1f7be0",
      c: "#ff8fbc",
      C: "#d95a8f",
      a: "#ffffff",
      k: "#ff8fbc",
      b: "#ffffff",
    },
    [{ rows: LONG_BACK, x: 4, y: 7 }],
  ),
} satisfies Readonly<Record<string, Figure>>;

export type FigureName = keyof typeof FIGURES;

export type Picture = {
  readonly image: HTMLCanvasElement;
  readonly width: number;
  readonly height: number;
};

export const pictureOf = (pen: Pen): Picture => ({
  image: pen.canvas,
  width: pen.canvas.width,
  height: pen.canvas.height,
});

const rowsOf = (text: string) => text.split("\n").slice(1);

/** One painted figure without a base, its feet on the last row. */
export function drawFigure(name: FigureName): Picture {
  const { width, height, parts, inks }: Figure = FIGURES[name];
  const pen = sheet(width, height);
  for (const { rows, x, y } of parts) stamp(pen, rowsOf(rows), inks, x, y);
  return pictureOf(pen);
}

/** The same drawing with a border of `depth` pixels in one colour all round it. */
export function bordered({ image, width, height }: Picture, color: string, depth: number): Picture {
  const pen = sheet(width + depth * 2, height + depth * 2);
  for (let dy = -depth; dy <= depth; dy++) {
    for (let dx = -depth; dx <= depth; dx++) {
      if (Math.abs(dx) + Math.abs(dy) <= depth) pen.drawImage(image, depth + dx, depth + dy);
    }
  }
  pen.globalCompositeOperation = "source-in";
  pen.fillStyle = color;
  pen.fillRect(0, 0, width + depth * 2, height + depth * 2);
  pen.globalCompositeOperation = "source-over";
  pen.drawImage(image, depth, depth);
  return pictureOf(pen);
}
