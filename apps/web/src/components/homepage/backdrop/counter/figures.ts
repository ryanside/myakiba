import { CHIBI, FRINGE, TWIN_BACK } from "./figure-art";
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
