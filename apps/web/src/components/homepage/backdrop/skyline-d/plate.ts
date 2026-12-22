import midDarkUrl from "@/assets/homepage/skyline-d/mid-dark.webp";
import midLightUrl from "@/assets/homepage/skyline-d/mid-light.webp";
import midPlateUrl from "@/assets/homepage/skyline-d/mid-plate.webp";
import plateUrl from "@/assets/homepage/skyline-d/plate.webp";
import surfaceUrl from "@/assets/homepage/skyline-d/surface.webp";
import { readPixels } from "../road/pixels";
import type { Pixels } from "../road/pixels";

export const PHOTO_COLUMNS = 622;
export const PHOTO_ROWS = 415;
export const MID_COLUMNS = 300;
export const MID_ROWS = 112;

const WINDOW_LIGHT = 25;
const BEACON_LIGHT = 26;
const LIGHTS = 27;

const LAMPLIGHT = [255, 206, 138] as const;
const BEACON_RED = [255, 38, 28] as const;

export type Theme = "dark" | "light";

type Plate = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

export type SkylineAssets = { readonly core: Plate; readonly far: Plate };

function shineChannel(light: number, c: number, photo: number): number {
  if (light === WINDOW_LIGHT) return LAMPLIGHT[c] ?? 0;
  if (light === BEACON_LIGHT) return BEACON_RED[c] ?? 0;
  return photo;
}

/** A plate holds, in each pixel: which light it is, how strong that light is, and whether it is city. */
function build(photo: Pixels, plate: Pixels, power: number): Plate {
  const size = photo.length / 4;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  for (let at = 0; at < size; at++) {
    const id = plate[at * 4] ?? 0;
    const strength = ((plate[at * 4 + 1] ?? 0) / 255) * power;
    light[at] = id;
    city[at] = (plate[at * 4 + 2] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      const value = photo[at * 4 + c] ?? 0;
      surface[at * 3 + c] = value;
      if (id > 0) shine[at * 3 + c] = shineChannel(id, c, value) * strength;
    }
  }
  return { surface, city, light, shine };
}

/** The far town by day has no lights: the picture's own alpha says where it stands. */
function buildUnlit(photo: Pixels): Plate {
  const size = photo.length / 4;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  for (let at = 0; at < size; at++) {
    city[at] = (photo[at * 4 + 3] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) surface[at * 3 + c] = photo[at * 4 + c] ?? 0;
  }
  return { surface, city, light: new Uint8Array(size), shine: new Float32Array(size * 3) };
}

async function loadCore(): Promise<Plate> {
  const [photo, plate] = await Promise.all([
    readPixels(surfaceUrl, PHOTO_COLUMNS, PHOTO_ROWS),
    readPixels(plateUrl, PHOTO_COLUMNS, PHOTO_ROWS),
  ]);
  return build(photo, plate, 1.45);
}

async function loadFar(theme: Theme): Promise<Plate> {
  if (theme === "light") return buildUnlit(await readPixels(midLightUrl, MID_COLUMNS, MID_ROWS));
  const [photo, plate] = await Promise.all([
    readPixels(midDarkUrl, MID_COLUMNS, MID_ROWS),
    readPixels(midPlateUrl, MID_COLUMNS, MID_ROWS),
  ]);
  return build(photo, plate, 1.35);
}

let core: Promise<Plate> | undefined;
const fars = new Map<Theme, Promise<Plate>>();

/** Loads the street, and only the far town of the theme on screen. */
export async function loadAssets(theme: Theme): Promise<SkylineAssets> {
  core ??= loadCore();
  const far = fars.get(theme) ?? loadFar(theme);
  fars.set(theme, far);
  const [near, behind] = await Promise.all([core, far]);
  return { core: near, far: behind };
}

export const lightIds = Array.from({ length: LIGHTS - 1 }, (_, i) => i + 1);
