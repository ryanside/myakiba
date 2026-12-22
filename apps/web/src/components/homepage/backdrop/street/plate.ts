import photoUrl from "@/assets/backgrounds/11-akihabara-bright-bitgrain.webp";
import plateUrl from "@/assets/homepage/street/plate.webp";

export const PHOTO_COLUMNS = 467;
export const PHOTO_ROWS = 311;

/** The lights in the plate. 1 to 15 are signs. The rest are never switched. */
export const SIGNS = 15;
const WINDOWS = 17;
const WARNING_LAMPS = 18;
export const LIGHTS = 19;

const LAMPLIGHT = [255, 208, 142] as const;
const WARNING_RED = [255, 40, 30] as const;

/** The street by day, and what shines in it at night. Colours are 0 to 255, three to a pixel. */
export type Plate = {
  /** The photo with its grain evened out. */
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

export async function readPixels(src: string): Promise<Uint8ClampedArray> {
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

const KERNEL = [
  [0, 0, 4],
  [-1, 0, 2],
  [1, 0, 2],
  [0, -1, 2],
  [0, 1, 2],
  [-1, -1, 1],
  [1, -1, 1],
  [-1, 1, 1],
  [1, 1, 1],
] as const;

function evenOut(photo: Uint8ClampedArray): Float32Array {
  const surface = new Float32Array(PHOTO_COLUMNS * PHOTO_ROWS * 3);
  for (let y = 0; y < PHOTO_ROWS; y++) {
    for (let x = 0; x < PHOTO_COLUMNS; x++) {
      const at = (y * PHOTO_COLUMNS + x) * 3;
      for (const [dx, dy, weight] of KERNEL) {
        const nx = Math.min(PHOTO_COLUMNS - 1, Math.max(0, x + dx));
        const ny = Math.min(PHOTO_ROWS - 1, Math.max(0, y + dy));
        const from = (ny * PHOTO_COLUMNS + nx) * 4;
        for (let c = 0; c < 3; c++) {
          surface[at + c] = (surface[at + c] ?? 0) + ((photo[from + c] ?? 0) * weight) / 16;
        }
      }
    }
  }
  return surface;
}

function shineOf(light: number, c: number, photo: number): number {
  if (light === WINDOWS) return LAMPLIGHT[c] ?? 0;
  if (light === WARNING_LAMPS) return WARNING_RED[c] ?? 0;
  return photo;
}

export function composePlate(
  photo: Uint8ClampedArray,
  plate: Uint8ClampedArray,
  surface: Float32Array,
): Plate {
  const size = PHOTO_COLUMNS * PHOTO_ROWS;
  const city = new Uint8Array(size);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  for (let at = 0; at < size; at++) {
    const id = plate[at * 4] ?? 0;
    const power = ((plate[at * 4 + 1] ?? 0) / 255) * 1.5;
    light[at] = id;
    city[at] = (plate[at * 4 + 2] ?? 0) > 127 ? 1 : 0;
    if (id === 0) continue;
    for (let c = 0; c < 3; c++) {
      shine[at * 3 + c] = shineOf(id, c, photo[at * 4 + c] ?? 0) * power;
    }
  }
  return { surface, city, light, shine };
}

async function build(): Promise<Plate> {
  const [photo, plate] = await Promise.all([readPixels(photoUrl), readPixels(plateUrl)]);
  return composePlate(photo, plate, evenOut(photo));
}

let plates: Promise<Plate> | undefined;
export const loadPlate = () => (plates ??= build());

export const WINDOW_LIGHT = WINDOWS;
export const windowShine = (c: number, power: number) => (LAMPLIGHT[c] ?? 0) * power;
