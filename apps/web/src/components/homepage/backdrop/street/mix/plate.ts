import mixUrl from "@/assets/homepage/street/mix.webp";
import plateUrl from "@/assets/homepage/street/plate.webp";
import { composePlate, readPixels } from "../plate";
import type { Plate } from "../plate";

/** The street with its photo sorted into a few flat colours per sign and wall. */
async function build(): Promise<Plate> {
  const [photo, plate] = await Promise.all([readPixels(mixUrl), readPixels(plateUrl)]);
  const surface = Float32Array.from({ length: (photo.length / 4) * 3 }, (_, i) => {
    return photo[Math.floor(i / 3) * 4 + (i % 3)] ?? 0;
  });
  return composePlate(photo, plate, surface);
}

let plates: Promise<Plate> | undefined;
export const loadMixPlate = () => (plates ??= build());
