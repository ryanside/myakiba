import { Outline } from "./gl/outline";
import type { Picture } from "./gl/renderer";

export function roundedRect(
  target: Outline,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  target.moveTo(x + r, y);
  target.lineTo(x + w - r, y);
  target.arc(x + w - r, y + r, r, -Math.PI / 2, 0);
  target.lineTo(x + w, y + h - r);
  target.arc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  target.lineTo(x + r, y + h);
  target.arc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  target.lineTo(x, y + r);
  target.arc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
}

export function starOutline(points: number, outer: number, inner: number, turn = 0): Outline {
  const outline = new Outline();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outer : inner;
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2 + turn;
    if (i === 0) outline.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else outline.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  outline.closePath();
  return outline;
}

/** A picture drawn once on a canvas and put on a part. */
export function drawn(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D) => void,
): Picture {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d");
  if (pen) draw(pen);
  return { source: canvas, flip: true };
}

export const FONT = '"Inter Variable", system-ui, sans-serif';
