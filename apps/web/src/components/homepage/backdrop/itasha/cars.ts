import largeMixUrl from "@/assets/homepage/itasha/cars-mix.webp";
import smallMixUrl from "@/assets/homepage/itasha/cars-mix-small.webp";
import largeUrl from "@/assets/homepage/itasha/cars.webp";
import smallUrl from "@/assets/homepage/itasha/cars-small.webp";
import signUrl from "@/assets/homepage/itasha/sign.webp";
import { mixed } from "../../mix";
import type { Rgb } from "./glow";

type Spot = readonly [x: number, y: number];

/** One car on the sheet, facing right. Spots count from its own top left corner. */
export type Car = {
  /** Its first row on the sheet. Its wheels stand in the row below its pictures. */
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly wheel: number;
  /** The middles of the rear and the front wheel. */
  readonly hubs: readonly [number, number];
  readonly nose: number;
  readonly head: Spot;
  readonly tail: Spot;
  /** Where the sun catches the paint. */
  readonly glint: readonly [Spot, Spot];
  /** The tube under its sills. */
  readonly tube: Rgb;
};

export type Garage = {
  readonly sheet: HTMLImageElement;
  readonly cars: readonly Car[];
  /** The shop sign, which only a wide street has room for. */
  readonly sign: HTMLImageElement | undefined;
};

/** The pictures of a car, in the order the sheet has them. */
export const VIEW = { day: 0, night: 1, brake: 2, blink: 3, lamps: 4 } as const;
/** The turns of a wheel, by day and then by night. */
export const TURNS = 6;

const CYAN: Rgb = [34, 224, 255];
const PINK: Rgb = [255, 61, 139];
const LIME: Rgb = [125, 255, 58];

const LARGE: readonly Car[] = [
  {
    top: 0,
    width: 325,
    height: 97,
    wheel: 47,
    hubs: [72, 247],
    nose: 317,
    head: [291, 40],
    tail: [19, 44],
    glint: [
      [199, 41],
      [100, 32],
    ],
    tube: CYAN,
  },
  {
    top: 144,
    width: 352,
    height: 116,
    wheel: 48,
    hubs: [84, 274],
    nose: 344,
    head: [324, 67],
    tail: [21, 61],
    glint: [
      [216, 48],
      [108, 37],
    ],
    tube: PINK,
  },
  {
    top: 308,
    width: 355,
    height: 110,
    wheel: 48,
    hubs: [84, 282],
    nose: 347,
    head: [331, 57],
    tail: [17, 58],
    glint: [
      [218, 46],
      [109, 35],
    ],
    tube: LIME,
  },
];

const SMALL: readonly Car[] = [
  {
    top: 0,
    width: 208,
    height: 62,
    wheel: 30,
    hubs: [46, 158],
    nose: 202,
    head: [186, 26],
    tail: [12, 28],
    glint: [
      [127, 26],
      [64, 20],
    ],
    tube: CYAN,
  },
  {
    top: 92,
    width: 225,
    height: 74,
    wheel: 31,
    hubs: [54, 175],
    nose: 220,
    head: [207, 43],
    tail: [14, 39],
    glint: [
      [138, 31],
      [69, 24],
    ],
    tube: PINK,
  },
  {
    top: 197,
    width: 227,
    height: 70,
    wheel: 31,
    hubs: [53, 180],
    nose: 222,
    head: [212, 36],
    tail: [11, 37],
    glint: [
      [139, 29],
      [70, 22],
    ],
    tube: LIME,
  },
];

async function picture(url: string): Promise<HTMLImageElement> {
  const image = new Image();
  image.src = url;
  await image.decode();
  return image;
}

async function open(small: boolean, mix: boolean): Promise<Garage> {
  if (small) {
    return { sheet: await picture(mix ? smallMixUrl : smallUrl), cars: SMALL, sign: undefined };
  }
  const [sheet, sign] = await Promise.all([
    picture(mix ? largeMixUrl : largeUrl),
    picture(signUrl),
  ]);
  return { sheet, cars: LARGE, sign };
}

const garages = new Map<string, Promise<Garage>>();

export function openGarage(small: boolean): Promise<Garage> {
  const mix = mixed();
  const key = `${small} ${mix}`;
  const known = garages.get(key) ?? open(small, mix);
  garages.set(key, known);
  return known;
}
