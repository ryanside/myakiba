import midDarkUrl from "@/assets/homepage/skyline-d/mid-dark.webp";
import midLightUrl from "@/assets/homepage/skyline-d/mid-light.webp";
import midPlateUrl from "@/assets/homepage/skyline-d/mid-plate.webp";
import plateUrl from "@/assets/homepage/skyline-d/plate.webp";
import surfaceUrl from "@/assets/homepage/skyline-d/surface.webp";

export const PHOTO_COLUMNS = 467;
export const PHOTO_ROWS = 311;
export const MID_COLUMNS = 300;
export const MID_ROWS = 112;

export const WINDOW_LIGHT = 25;
export const BEACON_LIGHT = 26;
const LIGHTS = 27;

const LAMPLIGHT = [255, 206, 138] as const;
const BEACON_RED = [255, 38, 28] as const;

export type Theme = "dark" | "light";

export type CorePlate = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

export type MidDark = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
  readonly light: Uint8Array;
  readonly shine: Float32Array;
};

export type MidLight = {
  readonly surface: Float32Array;
  readonly city: Uint8Array;
};

export type SkylineAssets = {
  readonly core: CorePlate;
  readonly midDark?: MidDark;
  readonly midLight?: MidLight;
};

export function readImage(
  image: HTMLImageElement,
  width: number,
  height: number,
): Uint8ClampedArray {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(width * height * 4);
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height).data;
}

function loadBitmap(
  src: string,
  width: number,
  height: number,
  onDone: (data: Uint8ClampedArray) => void,
) {
  const image = new Image();
  image.addEventListener(
    "load",
    () => {
      onDone(readImage(image, width, height));
    },
    { once: true },
  );
  image.src = src;
}

function shineChannel(light: number, c: number, photo: number): number {
  if (light === WINDOW_LIGHT) return LAMPLIGHT[c] ?? 0;
  if (light === BEACON_LIGHT) return BEACON_RED[c] ?? 0;
  return photo;
}

let cachedCore: CorePlate | undefined;
let cachedMidDark: MidDark | undefined;
let cachedMidLight: MidLight | undefined;

export function buildCore(photo: Uint8ClampedArray, plate: Uint8ClampedArray): CorePlate {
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

export function buildMidDark(photo: Uint8ClampedArray, plate: Uint8ClampedArray): MidDark {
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

export function buildMidLight(photo: Uint8ClampedArray): MidLight {
  const size = MID_COLUMNS * MID_ROWS;
  const surface = new Float32Array(size * 3);
  const city = new Uint8Array(size);
  for (let at = 0; at < size; at++) {
    city[at] = (photo[at * 4 + 3] ?? 0) > 127 ? 1 : 0;
    for (let c = 0; c < 3; c++) surface[at * 3 + c] = photo[at * 4 + c] ?? 0;
  }
  return { surface, city };
}

function ensureCore(onReady: (core: CorePlate) => void) {
  if (cachedCore) {
    onReady(cachedCore);
    return;
  }
  let photo: Uint8ClampedArray | undefined;
  let plate: Uint8ClampedArray | undefined;
  const finish = () => {
    if (!photo || !plate) return;
    cachedCore ??= buildCore(photo, plate);
    onReady(cachedCore);
  };
  loadBitmap(surfaceUrl, PHOTO_COLUMNS, PHOTO_ROWS, (data) => {
    photo = data;
    finish();
  });
  loadBitmap(plateUrl, PHOTO_COLUMNS, PHOTO_ROWS, (data) => {
    plate = data;
    finish();
  });
}

function ensureMidDark(onReady: (midDark: MidDark) => void) {
  if (cachedMidDark) {
    onReady(cachedMidDark);
    return;
  }
  let photo: Uint8ClampedArray | undefined;
  let plate: Uint8ClampedArray | undefined;
  const finish = () => {
    if (!photo || !plate) return;
    cachedMidDark ??= buildMidDark(photo, plate);
    onReady(cachedMidDark);
  };
  loadBitmap(midDarkUrl, MID_COLUMNS, MID_ROWS, (data) => {
    photo = data;
    finish();
  });
  loadBitmap(midPlateUrl, MID_COLUMNS, MID_ROWS, (data) => {
    plate = data;
    finish();
  });
}

function ensureMidLight(onReady: (midLight: MidLight) => void) {
  if (cachedMidLight) {
    onReady(cachedMidLight);
    return;
  }
  loadBitmap(midLightUrl, MID_COLUMNS, MID_ROWS, (data) => {
    cachedMidLight ??= buildMidLight(data);
    onReady(cachedMidLight);
  });
}

/** Loads only the shared core plate and the active theme's real mid-distance skyline. */
export function loadAssets(theme: Theme, onReady: (assets: SkylineAssets) => void) {
  let core: CorePlate | undefined;
  let midDark: MidDark | undefined;
  let midLight: MidLight | undefined;

  const deliver = () => {
    if (!core) return;
    if (theme === "dark" && midDark) onReady({ core, midDark });
    else if (theme === "light" && midLight) onReady({ core, midLight });
  };

  ensureCore((loaded) => {
    core = loaded;
    deliver();
  });
  if (theme === "dark") {
    ensureMidDark((loaded) => {
      midDark = loaded;
      deliver();
    });
  } else {
    ensureMidLight((loaded) => {
      midLight = loaded;
      deliver();
    });
  }
}

export const lightIds = Array.from({ length: LIGHTS - 1 }, (_, i) => i + 1);
