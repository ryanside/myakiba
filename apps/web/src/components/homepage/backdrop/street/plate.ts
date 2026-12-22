import photoUrl from "@/assets/homepage/street/photo.webp";
import plateUrl from "@/assets/homepage/street/plate.webp";

export const PHOTO_COLUMNS = 467;
export const PHOTO_ROWS = 311;

/** The lights in the plate. 1 to 15 are signs. The rest are never switched. */
export const SIGNS = 15;
const LAMPLIT = 17;
const WARNING_LAMPS = 18;
const OFFICES = 19;
export const LIGHTS = 20;
/** What a full green channel stands for. */
const STRONGEST = 2.5;

/** From a room's far corner to its ceiling light: [red, green, blue]. */
const LAMPLIGHT = [
  [96, 44, 12],
  [226, 138, 52],
  [255, 206, 122],
  [255, 238, 196],
] as const;
const OFFICE_LIGHT = [
  [22, 34, 44],
  [92, 124, 140],
  [184, 212, 220],
  [244, 252, 250],
] as const;
/** Big printed pictures. */
export const PICTURE_BOARDS: ReadonlySet<number> = new Set([8, 9, 10, 14]);
const WARNING_RED = [255, 40, 30] as const;

type Ramp = typeof LAMPLIGHT | typeof OFFICE_LIGHT;

function along(ramp: Ramp, c: number, power: number): number {
  const at = Math.min(ramp.length - 1, Math.max(0, (power / 1.15) * (ramp.length - 1)));
  const from = Math.min(ramp.length - 2, Math.floor(at));
  const low = ramp[from]?.[c] ?? 0;
  return low + ((ramp[from + 1]?.[c] ?? 0) - low) * (at - from);
}

/** The street by day, and what shines in it at night. Colours are 0 to 255, three to a pixel. */
export type Plate = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

async function readPixels(src: string): Promise<Uint8ClampedArray> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = PHOTO_COLUMNS;
  canvas.height = PHOTO_ROWS;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(PHOTO_COLUMNS * PHOTO_ROWS * 4);
  context.drawImage(image, 0, 0);
  return context.getImageData(0, 0, PHOTO_COLUMNS, PHOTO_ROWS).data;
}

function shineOf(light: number, c: number, photo: number, power: number): number {
  if (light === LAMPLIT) return along(LAMPLIGHT, c, power);
  if (light === OFFICES) return along(OFFICE_LIGHT, c, power);
  return (light === WARNING_LAMPS ? (WARNING_RED[c] ?? 0) : photo) * power;
}

async function build(): Promise<Plate> {
  const [photo, plate] = await Promise.all([readPixels(photoUrl), readPixels(plateUrl)]);
  const size = PHOTO_COLUMNS * PHOTO_ROWS;
  const city = new Uint8Array(size);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  const surface = new Float32Array(size * 3);
  for (let at = 0; at < size; at++) {
    const id = plate[at * 4] ?? 0;
    const power = ((plate[at * 4 + 1] ?? 0) / 255) * STRONGEST;
    light[at] = id;
    city[at] = (plate[at * 4 + 2] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      const own = photo[at * 4 + c] ?? 0;
      surface[at * 3 + c] = own;
      if (id > 0) shine[at * 3 + c] = shineOf(id, c, own, power);
    }
  }
  return { surface, city, light, shine };
}

let plates: Promise<Plate> | undefined;
export const loadPlate = () => (plates ??= build());

export const WINDOW_LIGHT = LAMPLIT;
export const windowShine = (c: number, power: number) => along(LAMPLIGHT, c, power);
