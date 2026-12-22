/** A baked picture, in its own dots. The kerb is the row where the buildings meet the street. */
export type Picture = {
  readonly columns: number;
  readonly rows: number;
  readonly kerb: number;
  /** The stretch of the rail bridge a train is seen on: its first column, its top row, its length. */
  readonly rail: readonly [column: number, row: number, span: number];
};

export const NIGHT: Picture = { columns: 416, rows: 392, kerb: 130, rail: [152, 107, 35] };
export const DAY: Picture = { columns: 418, rows: 420, kerb: 158, rail: [117, 132, 27] };

/** Where the picture's first dot sits in the section, in CSS pixels, and the row its foot starts on. */
export type Placement = {
  readonly left: number;
  readonly top: number;
  readonly foot: number;
};

export type Room = {
  readonly width: number;
  /** The app window's top edge, measured from the top of the section. */
  readonly ledge: number;
  readonly height: number;
  readonly ratio: number;
  readonly dot: number;
};

/** The street's kerb stands this far below the app window's top edge, in dots. */
const KERB_BELOW_LEDGE = 14;
/** The street thins out to the page over its last rows, which end where the section does. */
export const FOOT_ROWS = 40;
/** The picture's column that a phone centres on, and the one a desktop does. */
const PHONE_FOCUS = 0.65;
const DESK_FOCUS = 0.5;
const PHONE_COLUMNS = 142;
const DESK_COLUMNS = 400;

/** A dot is a whole number of the screen's own pixels, so it stays square, and the picture always
    reaches both edges. */
export function dotSize(picture: Picture, width: number, ratio: number): number {
  const ideal =
    width < 640 ? 2.75 : Math.max(Math.min(4.75, Math.max(3, width / 400)), width / 640);
  const dot = Math.round(ideal * ratio) / ratio;
  return dot * picture.columns >= width
    ? dot
    : Math.ceil((width / picture.columns) * ratio) / ratio;
}

export function place(picture: Picture, { width, ledge, height, ratio, dot }: Room): Placement {
  const columns = width / dot;
  const wide = Math.min(1, Math.max(0, (columns - PHONE_COLUMNS) / (DESK_COLUMNS - PHONE_COLUMNS)));
  const focus = (PHONE_FOCUS + (DESK_FOCUS - PHONE_FOCUS) * wide) * picture.columns;
  const first = Math.min(Math.max(0, focus - columns / 2), picture.columns - columns);
  const snap = (size: number) => Math.round(size * ratio) / ratio;
  const top = snap(ledge + (KERB_BELOW_LEDGE - picture.kerb) * dot);
  return {
    left: snap(-Math.round(first) * dot),
    top,
    foot: Math.min(Math.ceil((height - top) / dot), picture.rows) - FOOT_ROWS,
  };
}
