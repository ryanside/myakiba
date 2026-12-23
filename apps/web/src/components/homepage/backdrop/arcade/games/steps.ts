import { box, stamp } from "../../train/pixels";
import type { Pen } from "../../train/pixels";
import type { Game } from "./game";

export const STAGE_SCREEN = { width: 50, height: 34 } as const;

/** Steps come twice a second. */
export const BEAT = 0.5;
export type Lane = 0 | 1 | 2 | 3;
const CHART: readonly (Lane | undefined)[] = [
  0,
  3,
  1,
  2,
  0,
  undefined,
  3,
  0,
  2,
  1,
  3,
  undefined,
  0,
  2,
  3,
  1,
];

/** The arrow to step on at a beat: left, down, up or right. */
export const stepAt = (beat: number): Lane | undefined =>
  CHART[((beat % CHART.length) + CHART.length) % CHART.length];

const LANES = ["#ff4f93", "#35c3f2", "#ffd21f", "#ff4f93"] as const;

export const ARROWS = [
  ["..#....", ".##....", "#######", "#######", ".##....", "..#...."],
  ["..##..", "..##..", "..##..", "######", ".####.", "..##.."],
  ["..##..", ".####.", "######", "..##..", "..##..", "..##.."],
  ["....#..", "....##.", "#######", "#######", "....##.", "....#.."],
] as const;

const TOP = 4;
/** Dots an arrow climbs in one beat. */
const CLIMB = 11;

/** Arrows climb to the row at the top, where the dancer's foot meets them. */
export class Steps implements Game {
  time = 0;

  tick(seconds: number): void {
    this.time += seconds;
  }

  draw(pen: Pen): void {
    const { width, height } = STAGE_SCREEN;
    const now = this.time / BEAT;
    box(pen, "#ff8a1c", 0, 0, width, height);
    for (let ring = 6; ring > 0; ring--) {
      const wave = (ring + (now % 2) / 2) * 6;
      const color = ring % 2 === 0 ? "#ffb63d" : "#ff9626";
      const half = Math.round(wave);
      box(pen, color, width / 2 - half, Math.max(0, height / 2 - half), half * 2, half * 2);
    }
    box(pen, "rgba(20,8,0,0.58)", 7, 0, 36, height);
    const beat = Math.floor(now);
    for (const lane of [0, 1, 2, 3] as const) {
      const hit = stepAt(beat) === lane && now - beat < 0.4;
      this.#arrow(pen, lane, TOP, hit ? "#ffffff" : "#5a5a5a");
    }
    for (let ahead = 1; ahead < 4; ahead++) {
      const lane = stepAt(beat + ahead);
      if (lane === undefined) continue;
      const y = TOP + (beat + ahead - now) * CLIMB;
      this.#arrow(pen, lane, Math.round(y), LANES[lane]);
    }
    box(pen, "#2fd16b", 9, 1, 20 + Math.round(Math.sin(now * 0.3) * 6), 1);
  }

  #arrow(pen: Pen, lane: Lane, y: number, color: string) {
    stamp(pen, ARROWS[lane], { "#": color }, 9 + lane * 8 + (lane === 1 || lane === 2 ? 1 : 0), y);
  }
}
