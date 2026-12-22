import mixUrl from "@/assets/homepage/street/mix.webp";
import plateUrl from "@/assets/homepage/street/mix-plate.webp";
import { layOut } from "../layout";
import type { Fit } from "../layout";
import { composePlate, readPixels } from "../plate";
import type { Plate } from "../plate";

/** The plate's third channel is this much above the number of the building a pixel belongs to. */
const CITY = 128;

let buildings: Plate | undefined;

/** The street drawn as flat walls, each sign and window in its own few colours. */
async function build(): Promise<Plate> {
  const [picture, lights] = await Promise.all([readPixels(mixUrl), readPixels(plateUrl)]);
  const surface = Float32Array.from({ length: (picture.length / 4) * 3 }, (_, i) => {
    return picture[Math.floor(i / 3) * 4 + (i % 3)] ?? 0;
  });
  const plate = composePlate(picture, lights, surface);
  buildings = {
    ...plate,
    light: plate.light.map((_, at) => Math.max(0, (lights[at * 4 + 2] ?? 0) - CITY)),
  };
  return plate;
}

let plates: Promise<Plate> | undefined;
export const loadMixPlate = () => (plates ??= build());

/** The building at each pixel of a street laid out to fit, or 0 where the plate has none. */
export function buildingsIn(fit: Fit): Uint8Array {
  return buildings ? layOut(buildings, fit).light : new Uint8Array(fit.columns * fit.rows);
}
