import cornerUrl from "@/assets/homepage/skyline-d/corner.webp";
import midDarkUrl from "@/assets/homepage/skyline-d/mid-dark.webp";
import midLightUrl from "@/assets/homepage/skyline-d/mid-light.webp";
import midPlateUrl from "@/assets/homepage/skyline-d/mid-plate.webp";
import plateUrl from "@/assets/homepage/skyline-d/plate.webp";

export const PHOTO_COLUMNS = 467;
export const PHOTO_ROWS = 311;
export const MID_COLUMNS = 300;
export const MID_ROWS = 112;

export const WINDOW_LIGHT = 25;
export const BEACON_LIGHT = 26;

const LAMPLIGHT = [255, 206, 138] as const;
const BEACON_RED = [255, 38, 28] as const;

export type Theme = "dark" | "light";

type CorePlate = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

type MidDark = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

type MidLight = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
};

export type SkylineAssets = {
  readonly core: CorePlate;
  readonly midDark?: MidDark;
  readonly midLight?: MidLight;
};

function shineChannel(light: number, c: number, photo: number): number {
  if (light === WINDOW_LIGHT) return LAMPLIGHT[c] ?? 0;
  if (light === BEACON_LIGHT) return BEACON_RED[c] ?? 0;
  return photo;
}

function buildCore(photo: Uint8ClampedArray, plate: Uint8ClampedArray): CorePlate {
  const size = PHOTO_COLUMNS * PHOTO_ROWS;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  for (let at = 0; at < size; at++) {
    const id = plate[at * 4] ?? 0;
    const power = ((plate[at * 4 + 1] ?? 0) / 255) * 1.45;
    light[at] = id;
    city[at] = (plate[at * 4 + 2] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      const value = photo[at * 4 + c] ?? 0;
      surface[at * 3 + c] = value;
      if (id > 0) shine[at * 3 + c] = shineChannel(id, c, value) * power;
    }
  }
  return { surface, city, light, shine };
}

function buildMidDark(photo: Uint8ClampedArray, plate: Uint8ClampedArray): MidDark {
  const size = MID_COLUMNS * MID_ROWS;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  const light = new Uint8Array(size);
  const shine = new Float32Array(size * 3);
  for (let at = 0; at < size; at++) {
    const id = plate[at * 4] ?? 0;
    const power = ((plate[at * 4 + 1] ?? 0) / 255) * 1.35;
    light[at] = id;
    city[at] = (plate[at * 4 + 2] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) {
      const value = photo[at * 4 + c] ?? 0;
      surface[at * 3 + c] = value;
      if (id > 0) shine[at * 3 + c] = value * power;
    }
  }
  return { surface, city, light, shine };
}

function buildMidLight(photo: Uint8ClampedArray): MidLight {
  const size = MID_COLUMNS * MID_ROWS;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  for (let at = 0; at < size; at++) {
    city[at] = (photo[at * 4 + 3] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) surface[at * 3 + c] = photo[at * 4 + c] ?? 0;
  }
  return { surface, city };
}

async function read(src: string, width: number, height: number): Promise<Uint8ClampedArray> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(width * height * 4);
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

const readPhoto = (src: string) => read(src, PHOTO_COLUMNS, PHOTO_ROWS);
const readMid = (src: string) => read(src, MID_COLUMNS, MID_ROWS);

async function build(theme: Theme): Promise<SkylineAssets> {
  const corner = Promise.all([readPhoto(cornerUrl), readPhoto(plateUrl)]);
  if (theme === "light") {
    const [core, mid] = await Promise.all([corner, readMid(midLightUrl)]);
    return { core: buildCore(...core), midLight: buildMidLight(mid) };
  }
  const [core, mid, plate] = await Promise.all([corner, readMid(midDarkUrl), readMid(midPlateUrl)]);
  return { core: buildCore(...core), midDark: buildMidDark(mid, plate) };
}

const built = new Map<Theme, Promise<SkylineAssets>>();

/** The corner and the town behind it, sorted into a few flat colours per sign and wall. */
export function loadAssets(theme: Theme): Promise<SkylineAssets> {
  const assets = built.get(theme) ?? build(theme);
  built.set(theme, assets);
  return assets;
}
