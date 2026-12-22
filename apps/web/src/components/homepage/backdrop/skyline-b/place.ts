/** A baked town, in its own pixels. The kerb is the row where the buildings meet the street. */
export type Picture = {
  readonly columns: number;
  readonly kerb: number;
  /** How many of its pixels stand side by side where the day picture has one. */
  readonly grain: number;
};

export const NIGHT: Picture = { columns: 540, kerb: 174, grain: 4 / 3 };
export const DAY: Picture = { columns: 418, kerb: 158, grain: 1 };

/** The stretch of the day's rail bridge a train is seen on: first column, top row, length. */
export const RAIL = { column: 117, row: 132, span: 27 } as const;

export type Room = {
  readonly width: number;
  /** The app window's top edge, measured from the top of the section. */
  readonly ledge: number;
  readonly ratio: number;
  readonly dot: number;
};

/** The street's kerb stands this far below the app window's top edge, in the day's pixels. */
const KERB_BELOW_LEDGE = 14;
/** The part of the picture that a phone centres on, and the part a desktop does. */
const PHONE_FOCUS = 0.65;
const DESK_FOCUS = 0.5;
const PHONE_COLUMNS = 142;
const DESK_COLUMNS = 400;

/** A pixel is a whole number of the screen's own, so it stays square, and the picture always
    reaches both edges. */
export function dotSize({ columns, grain }: Picture, width: number, ratio: number): number {
  const ideal =
    width < 640 ? 2.75 : Math.max(Math.min(4.75, Math.max(3, width / 400)), width / 640);
  const dot = Math.round((ideal / grain) * ratio) / ratio;
  return dot * columns >= width ? dot : Math.ceil((width / columns) * ratio) / ratio;
}

/** Where the picture's first pixel sits in the section, in CSS pixels. */
export function place(picture: Picture, { width, ledge, ratio, dot }: Room) {
  const columns = width / dot;
  const wide = (columns / picture.grain - PHONE_COLUMNS) / (DESK_COLUMNS - PHONE_COLUMNS);
  const share = PHONE_FOCUS + (DESK_FOCUS - PHONE_FOCUS) * Math.min(1, Math.max(0, wide));
  const first = Math.min(
    Math.max(0, share * picture.columns - columns / 2),
    picture.columns - columns,
  );
  const snap = (size: number) => Math.round(size * ratio) / ratio;
  return {
    left: snap(-Math.round(first) * dot),
    top: snap(ledge + (KERB_BELOW_LEDGE * picture.grain - picture.kerb) * dot),
  };
}
