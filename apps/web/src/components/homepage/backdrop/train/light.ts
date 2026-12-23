import { settle } from "../../effect/settle";
import type { Field } from "../../effect/settle";
import { sheet } from "./pixels";
import type { Pen } from "./pixels";

type Ink = readonly [r: number, g: number, b: number, alpha: number];

/** A light's colours, from where it ends to its heart. */
export type Ramp = readonly [end: Ink, ...rest: Ink[]];

export type Area = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

function inkAt(ramp: Ramp, level: number): Ink {
  const at = level * (ramp.length - 1);
  const [end] = ramp;
  const from = ramp[Math.floor(at)] ?? end;
  const to = ramp[Math.ceil(at)] ?? from;
  const mix = (channel: 0 | 1 | 2 | 3) =>
    from[channel] + (to[channel] - from[channel]) * (at - Math.floor(at));
  return [mix(0), mix(1), mix(2), Math.round(mix(3) * 255)];
}

/** Lays a light over what is drawn in `area`, in the page's effect. */
export function shine(pen: Pen, { x, y, width, height }: Area, ramp: Ramp, field: Field) {
  if (width <= 0 || height <= 0) return;
  const light = sheet(width, height);
  const frame = light.createImageData(width, height);
  const inks = new Map<number, Ink>();
  for (let at = 0; at < width * height; at++) {
    const level = settle(field, x + (at % width), y + Math.floor(at / width), ramp.length - 1);
    const ink = inks.get(level) ?? inkAt(ramp, level);
    inks.set(level, ink);
    frame.data.set(ink, at * 4);
  }
  light.putImageData(frame, 0, 0);
  pen.drawImage(light.canvas, x, y);
}

/** How strong the nearest of a row of lights is, each fading out over its own oval. */
export function pools(
  centers: readonly number[],
  y: number,
  { flat, across, down }: { readonly flat: number; readonly across: number; readonly down: number },
): Field {
  return (x, row) => {
    let aside = Infinity;
    for (const center of centers) aside = Math.min(aside, Math.abs(x - center));
    return 1 - Math.hypot(Math.max(0, aside - flat) / across, (row - y) / down);
  };
}
