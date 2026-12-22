import { pack } from "@/components/homepage/dither";
import type { Street } from "./layout";
import { CITY } from "./scene";

/** Draws a calm yellow Chuo-Sobu Line train gliding across the green viaduct in the center skyline. */
export function paintTrain(street: Street, target: Uint32Array, phase: number, dark: boolean) {
  const { viaduct, columns, rows, ground } = street;
  const span = viaduct.right - viaduct.left;
  if (span < 36 || viaduct.row < 4 || viaduct.row >= rows - 3) return;
  // Train crosses smoothly over 46% of a 16-second loop, starting in view shortly after load
  const cycle = ((phase + 2.2) / 16) % 1;
  if (cycle > 0.46) return;
  const trainLen = 22;
  const progress = cycle / 0.46;
  const head = Math.round(viaduct.left - trainLen + (span + trainLen * 2) * progress);
  const y = viaduct.row;

  const body = dark ? pack(210, 178, 52, 255) : pack(238, 198, 36, 255);
  const roof = dark ? pack(72, 76, 86, 255) : pack(192, 198, 206, 255);
  const win = dark ? pack(255, 232, 168, 255) : pack(68, 86, 108, 255);

  for (let i = 0; i < trainLen; i++) {
    const x = head + i;
    if (x < viaduct.left || x >= viaduct.right || x < 0 || x >= columns) continue;
    // Clip cleanly behind foreground buildings!
    const topAt = (y - 1) * columns + x;
    const midAt = y * columns + x;
    if (ground[topAt] === CITY || ground[midAt] === CITY) continue;
    // Tiny 1px gap between 3 cars
    if (i === 7 || i === 15) continue;
    target[topAt] = roof;
    target[midAt] = i % 2 === 1 ? win : body;
  }
}

/** Subtle passing Tokyo taxi headlights/taillights on the distant avenue below the kerb. */
export function paintTraffic(street: Street, target: Uint32Array, phase: number, dark: boolean) {
  const { columns, rows, kerb } = street;
  const laneY = kerb + 6;
  if (laneY < 0 || laneY >= rows - 4) return;
  const travel = columns + 24;
  const car1 = Math.round(((phase * 9.5) % travel) - 12);
  const car2 = Math.round(columns + 12 - ((phase * 7.2 + columns * 0.45) % travel));

  if (dark) {
    // Warm headlight & subtle wet reflection underneath
    for (const [cx, headCol, tailCol] of [
      [car1, pack(255, 238, 185, 255), pack(235, 48, 38, 255)],
      [car2, pack(235, 48, 38, 255), pack(255, 238, 185, 255)],
    ] as const) {
      if (cx >= 2 && cx < columns - 4) {
        target[laneY * columns + cx] = tailCol;
        target[laneY * columns + cx + 1] = pack(32, 34, 40, 255);
        target[laneY * columns + cx + 2] = pack(32, 34, 40, 255);
        target[laneY * columns + cx + 3] = headCol;
        // Soft 2px wet road reflection directly below headlights
        if (laneY + 2 < rows) {
          target[(laneY + 1) * columns + cx + 3] = pack(140, 124, 88, 255);
          target[(laneY + 2) * columns + cx + 3] = pack(78, 66, 46, 255);
          target[(laneY + 1) * columns + cx] = pack(125, 32, 26, 255);
        }
      }
    }
  } else {
    // Sunlit daytime Tokyo yellow/white cabs gliding calmly along Chuo-dori
    for (const [cx, bodyCol] of [
      [car1, pack(238, 192, 42, 255)],
      [car2, pack(236, 238, 242, 255)],
    ] as const) {
      if (cx >= 2 && cx < columns - 5) {
        target[(laneY - 1) * columns + cx + 1] = pack(98, 118, 136, 255);
        target[(laneY - 1) * columns + cx + 2] = pack(98, 118, 136, 255);
        target[laneY * columns + cx] = bodyCol;
        target[laneY * columns + cx + 1] = bodyCol;
        target[laneY * columns + cx + 2] = bodyCol;
        target[laneY * columns + cx + 3] = bodyCol;
        // Crisp sunlit shadow under car
        target[(laneY + 1) * columns + cx + 1] = pack(88, 92, 102, 255);
        target[(laneY + 1) * columns + cx + 2] = pack(88, 92, 102, 255);
        target[(laneY + 1) * columns + cx + 3] = pack(88, 92, 102, 255);
      }
    }
  }
}
