import { bayer, pack } from "@/components/homepage/dither";
import { CELL } from "./glow";
import type { Glow, Thrown } from "./glow";
import { CITY, MID_CITY, ROAD, SKY } from "./layout";
import type { Street } from "./layout";

const NIGHT_STEPS = 12;
const DAY_STEPS = 12;

/** Luminance-only ordered Bayer dithering prevents cheap colored speckle on grey/white walls. */
function ditherLuma(
  r: number,
  g: number,
  b: number,
  limit: number,
  steps: number,
  neutralClamp: number,
): number {
  const cr = Math.min(255, Math.max(0, r));
  const cg = Math.min(255, Math.max(0, g));
  const cb = Math.min(255, Math.max(0, b));
  const luma = cr * 0.299 + cg * 0.587 + cb * 0.114;
  if (luma < 0.5) return 0;

  // Keep neutral concrete/asphalt pure stone grey with zero chromatic noise
  const maxC = Math.max(cr, cg, cb);
  const minC = Math.min(cr, cg, cb);
  const chroma = maxC - minC;
  const satScale = chroma < neutralClamp ? chroma / neutralClamp : 1;
  const nr = luma + (cr - luma) * satScale;
  const ng = luma + (cg - luma) * satScale;
  const nb = luma + (cb - luma) * satScale;

  const targetLuma = Math.min(255, (Math.floor((luma / 255) * steps + limit) * 255) / steps);
  const gain = targetLuma / luma;
  const or = Math.min(255, Math.round(nr * gain));
  const og = Math.min(255, Math.round(ng * gain));
  const ob = Math.min(255, Math.round(nb * gain));
  return pack(or, og, ob, 255);
}

/** How much real surface color an unlit wall keeps at night, and how dark unlit shadow is. */
const NIGHT_COLOR = 0.64;
const NIGHT_AMBIENT = 0.135;
const MID_AMBIENT = 0.24;
const SKY_CATCH = 0.085;

/** Dark page background: oklch(0.15 0 89.9) -> #0b0b0b (11, 11, 11). */
const DARK_BG_R = 11;
const DARK_BG_G = 11;
const DARK_BG_B = 11;

export type Night = {
  readonly paint: (target: Uint32Array, level: (id: number) => number, phase: number) => void;
};

export type Day = (target: Uint32Array, phase: number, glint: number) => void;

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

export function createNight(street: Street, grid: Glow, thrown: readonly Thrown[]): Night {
  const { columns, rows, ground, surface, light, shine, skyQuiet, kerb } = street;
  const cells = new Float32Array(grid.columns * grid.rows * 3);
  const levels = new Float32Array(32);

  return {
    paint: (target, level, phase) => {
      cells.fill(0);
      levels.fill(0);
      for (const { id, cells: own } of thrown) {
        const on = level(id);
        levels[id] = on;
        if (on === 0) continue;
        for (let i = 0; i < cells.length; i++) cells[i] = (cells[i] ?? 0) + (own[i] ?? 0) * on;
      }

      for (let y = 0; y < rows; y++) {
        const gy = Math.max(0, (y + 0.5) / CELL - 0.5);
        const top = Math.min(grid.rows - 2, Math.floor(gy));
        const fy = Math.max(0, Math.min(1, gy - top));
        // Subtle calm wet-asphalt reflection shimmer (only below kerb, tiny 0.06 organic ripple)
        const shimmer =
          y > kerb ? 0.94 + 0.06 * Math.sin(y * 0.65 - phase * 1.6 + (y % 3) * 1.1) : 1;

        for (let x = 0; x < columns; x++) {
          const at = y * columns + x;
          const kind = ground[at];
          const gx = Math.max(0, (x + 0.5) / CELL - 0.5);
          const left = Math.min(grid.columns - 2, Math.floor(gx));
          const fx = Math.max(0, Math.min(1, gx - left));
          const cell = (top * grid.columns + left) * 3;
          const below = cell + grid.columns * 3;

          const c0 =
            ((cells[cell] ?? 0) * (1 - fx) + (cells[cell + 3] ?? 0) * fx) * (1 - fy) +
            ((cells[below] ?? 0) * (1 - fx) + (cells[below + 3] ?? 0) * fx) * fy;
          const c1 =
            ((cells[cell + 1] ?? 0) * (1 - fx) + (cells[cell + 4] ?? 0) * fx) * (1 - fy) +
            ((cells[below + 1] ?? 0) * (1 - fx) + (cells[below + 4] ?? 0) * fx) * fy;
          const c2 =
            ((cells[cell + 2] ?? 0) * (1 - fx) + (cells[cell + 5] ?? 0) * fx) * (1 - fy) +
            ((cells[below + 2] ?? 0) * (1 - fx) + (cells[below + 5] ?? 0) * fx) * fy;

          const limit = bayer(x, y);

          if (kind === SKY) {
            // Keep open sky behind hero words spotless #0b0b0b; preserve real neon color in subtle roof halo
            const hush = skyQuiet[at] ?? 1;
            const gr = c0 * SKY_CATCH * hush;
            const gg = c1 * SKY_CATCH * hush;
            const gb = c2 * SKY_CATCH * hush;
            if (gr + gg + gb < 9) {
              target[at] = 0;
            } else {
              target[at] = ditherLuma(
                DARK_BG_R + gr,
                DARK_BG_G + gg,
                DARK_BG_B + gb,
                limit,
                NIGHT_STEPS,
                3,
              );
            }
            continue;
          }

          const sr = surface[at * 3] ?? 0;
          const sg = surface[at * 3 + 1] ?? 0;
          const sb = surface[at * 3 + 2] ?? 0;
          const own = light[at] ?? 0;
          const shining = own === 0 ? 0 : (levels[own] ?? 0);

          if (kind === ROAD) {
            // Wet dark asphalt mirrors saturated vertical neon streaks directly underneath signs!
            const roadBase = sr * 0.14;
            const paintReflect = sr > 150 ? 0.34 : 0.22;
            const r = roadBase + (sr / 255) * c0 * 0.62 + c0 * paintReflect * shimmer;
            const g = roadBase + (sg / 255) * c1 * 0.62 + c1 * paintReflect * shimmer;
            const b = roadBase * 1.08 + (sb / 255) * c2 * 0.62 + c2 * paintReflect * shimmer;
            target[at] = ditherLuma(r, g, b, limit, NIGHT_STEPS, 16);
            continue;
          }

          const grey = (sr * 0.299 + sg * 0.587 + sb * 0.114) * (1 - NIGHT_COLOR);
          const wr = grey + sr * NIGHT_COLOR;
          const wg = grey + sg * NIGHT_COLOR;
          const wb = grey + sb * NIGHT_COLOR;
          const amb = kind === MID_CITY ? MID_AMBIENT : NIGHT_AMBIENT;
          const bounceGain = kind === MID_CITY ? 0.45 : 0.92;

          const lr = wr * amb + (wr / 255) * c0 * bounceGain;
          const lg = wg * amb + (wg / 255) * c1 * bounceGain;
          const lb = wb * amb + (wb / 255) * c2 * bounceGain;

          const vr = lr * (1 - shining) + (shine[at * 3] ?? 0) * shining;
          const vg = lg * (1 - shining) + (shine[at * 3 + 1] ?? 0) * shining;
          const vb = lb * (1 - shining) + (shine[at * 3 + 2] ?? 0) * shining;

          target[at] = ditherLuma(vr, vg, vb, limit, NIGHT_STEPS, 16);
        }
      }

      if (phase >= 0) {
        paintTrain(street, target, phase, true);
        paintTraffic(street, target, phase, true);
      }
    },
  };
}

/** True Tokyo daylight: clear blue sky dissolving cleanly into page white, full IRL building color, sunlit living street. */
export function paintDay(street: Street, target: Uint32Array, phase: number, glint: number) {
  const { columns, rows, ground, surface, light, roadShadow, ledge, words } = street;
  // Hero headline and buttons sit on spotless pure white; crisp cerulean halftone opens cleanly below buttons
  const skyStart = Math.max(0, words.bottom + 5);
  const skyEnd = Math.max(skyStart + 20, ledge + 12);

  for (let y = 0; y < rows; y++) {
    const skyT = Math.min(1, Math.max(0, (y - skyStart) / (skyEnd - skyStart)));
    // Pure crisp Tokyo sky blue (ZERO grey neutral clamp!)
    const skyR = Math.round(218 - 54 * skyT);
    const skyG = Math.round(238 - 28 * skyT);
    const skyB = Math.round(254 - 4 * skyT);
    const skyPack = pack(skyR, skyG, skyB, 255);
    const skyAlpha = skyT * skyT;

    for (let x = 0; x < columns; x++) {
      const at = y * columns + x;
      const kind = ground[at];
      const limit = bayer(x, y);

      if (kind === SKY) {
        if (skyAlpha <= 0.01) {
          target[at] = 0;
        } else {
          // Pure crisp blue-to-white Bayer 8x8 halftone: zero muddy grey dot band!
          target[at] = limit < skyAlpha * 1.15 ? skyPack : 0;
        }
        continue;
      }

      const sr = surface[at * 3] ?? 0;
      const sg = surface[at * 3 + 1] ?? 0;
      const sb = surface[at * 3 + 2] ?? 0;

      if (kind === ROAD) {
        // Real sunlit Chuo-dori asphalt with crisp diagonal architectural shadows & subtle kerb bounce!
        const sh = roadShadow[at] ?? 0;
        const leftWarm = Math.max(0, 1 - x / Math.max(1, columns * 0.24)) * 9;
        const rightWarm = Math.max(0, (x - columns * 0.76) / Math.max(1, columns * 0.24)) * 8;
        const r = sr * (1 - sh * 0.28) + leftWarm + rightWarm;
        const g = sg * (1 - sh * 0.25) + leftWarm * 0.45 + rightWarm * 0.55;
        const b = sb * (1 - sh * 0.18) + rightWarm * 0.25;
        target[at] = ditherLuma(r, g, b, limit, DAY_STEPS, 18);
        continue;
      }

      if (kind === MID_CITY) {
        // Authentic daylight aerial perspective: crisp readable distant Akihabara skyline
        const haze = 0.14;
        const r = sr * (1 - haze) + 190 * haze;
        const g = sg * (1 - haze) + 218 * haze;
        const b = sb * (1 - haze) + 246 * haze;
        target[at] = ditherLuma(r, g, b, limit, DAY_STEPS, 16);
        continue;
      }

      // Foreground Akihabara buildings: FULL TRUE IRL DAYLIGHT COLOR (zero grey-with-colored-patches!)
      // Subtle crisp sunlight lift + tiny clean glint on signs when ADD_EVENT fires
      const own = light[at] ?? 0;
      const pulse = own > 0 && glint > 0 ? 1 + glint * 0.14 : 1;
      const r = Math.min(255, (sr * 1.03 + 6) * pulse);
      const g = Math.min(255, (sg * 1.03 + 6) * pulse);
      const b = Math.min(255, (sb * 1.03 + 6) * pulse);
      target[at] = ditherLuma(r, g, b, limit, DAY_STEPS, 16);
    }
  }

  if (phase >= 0) {
    paintTrain(street, target, phase, false);
    paintTraffic(street, target, phase, false);
  }
}
