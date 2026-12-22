import photoUrl from "@/assets/homepage/skyline-d/mix.webp";
import midDarkUrl from "@/assets/homepage/skyline-d/mix-mid-dark.webp";
import midLightUrl from "@/assets/homepage/skyline-d/mix-mid-light.webp";
import midPlateUrl from "@/assets/homepage/skyline-d/mix-mid-plate.webp";
import plateUrl from "@/assets/homepage/skyline-d/mix-plate.webp";
import {
  buildCore,
  buildMidDark,
  buildMidLight,
  MID_COLUMNS,
  MID_ROWS,
  PHOTO_COLUMNS,
  PHOTO_ROWS,
  readImage,
} from "../plate";
import type { SkylineAssets, Theme } from "../plate";

async function read(src: string, width: number, height: number): Promise<Uint8ClampedArray> {
  const image = new Image();
  image.src = src;
  await image.decode();
  return readImage(image, width, height);
}

const readPhoto = (src: string) => read(src, PHOTO_COLUMNS, PHOTO_ROWS);
const readMid = (src: string) => read(src, MID_COLUMNS, MID_ROWS);

async function build(theme: Theme): Promise<SkylineAssets> {
  const corner = Promise.all([readPhoto(photoUrl), readPhoto(plateUrl)]);
  if (theme === "light") {
    const [core, mid] = await Promise.all([corner, readMid(midLightUrl)]);
    return { core: buildCore(...core), midLight: buildMidLight(mid) };
  }
  const [core, mid, plate] = await Promise.all([corner, readMid(midDarkUrl), readMid(midPlateUrl)]);
  return { core: buildCore(...core), midDark: buildMidDark(mid, plate) };
}

const built = new Map<Theme, Promise<SkylineAssets>>();

/** The corner and the town behind it, sorted into a few flat colours per sign and wall. */
export async function loadMixAssets(theme: Theme, onReady: (assets: SkylineAssets) => void) {
  const assets = built.get(theme) ?? build(theme);
  built.set(theme, assets);
  onReady(await assets);
}
