type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

/** What the street has to fit, in CSS pixels from the section's top left corner. */
export type Room = { readonly width: number; readonly height: number; readonly window: Box };

/** The street in its own pixels. */
export type Street = {
  readonly width: number;
  readonly height: number;
  /** A phone gets the small set of cars, and everything on the street with it. */
  readonly small: boolean;
  /** Pixels to a centimetre. */
  readonly scale: number;
  readonly window: Box;
  /** The foot of the wall behind the pavement. */
  readonly wall: number;
  /** Where the road starts, below the kerb. */
  readonly road: number;
  /** Where the tyres meet the road. */
  readonly lane: number;
  /** Where a car's nose comes to rest at a red light, far enough in to show the whole car. */
  readonly stop: number;
  readonly zebra: { readonly left: number; readonly right: number };
  /** The middle of the pedestrian signal's pole. */
  readonly signal: number;
  /** The middle of the utility pole, where the margin has room for one. */
  readonly pole: number | undefined;
};

/** CSS pixels to one of the street's. */
export const DOT = 2;

const PHONE = 640;

export function layStreet({ width: across, height: down, window }: Room): Street {
  const small = across < PHONE;
  const scale = small ? 0.46 : 0.72;
  const cm = (length: number) => Math.round(length * scale);
  const width = Math.ceil(across / DOT);
  const height = Math.ceil(down / DOT);
  const box = {
    left: Math.round(window.left / DOT),
    top: Math.round(window.top / DOT),
    right: Math.round(window.right / DOT),
    bottom: Math.round(window.bottom / DOT),
  };
  const wall = box.bottom + cm(196);
  const road = wall + cm(30);
  const signal = small ? width - cm(24) : Math.min(box.right - cm(30), width - cm(40));
  const beside = signal - cm(326);
  const stop = small ? width - cm(18) : Math.max(beside, Math.min(cm(472), width * 0.78));
  const zebra = { left: Math.round(stop) + cm(76), right: Math.round(stop) + cm(292) };
  return {
    width,
    height,
    small,
    scale,
    window: box,
    wall,
    road,
    lane: road + cm(22),
    stop,
    zebra,
    signal,
    pole: box.left > cm(84) ? Math.round(box.left * 0.52) : undefined,
  };
}
