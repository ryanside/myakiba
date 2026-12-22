import { PAPERS } from "../backdrop/capsules/palette";
import { STEP, floorAt, makeBall, step, wallAt } from "../backdrop/capsules/physics";
import type { Ball, World } from "../backdrop/capsules/physics";
import { paintCapsule, spriteSize } from "../backdrop/capsules/sprite";
import type { Look } from "../backdrop/capsules/sprite";
import { FLOOR, paintBay, paintHalf, paintLip } from "./bay-art";
import { dot, makeSprite, stamp } from "./surface";
import type { Sprite, Surface } from "./surface";
import { paintToy } from "./toy-art";

/** Where a capsule comes in, in canvas pixels from the middle of the tray's floor. */
export type Entry = { readonly x: number; readonly y: number; readonly angle: number };

type Load =
  | { readonly kind: "none" }
  | { readonly kind: "capsule"; readonly ball: Ball; readonly world: World; landed: number }
  | { readonly kind: "toy"; readonly look: Look; readonly from: Entry; open: number };

type Dot = { x: number; y: number; vx: number; vy: number; life: number; readonly tone: number };

const OPEN_FOR = 0.42;
const DOTS = 48;
const DOT_PULL = 620;
/** How long what is left in the tray takes to drop out of it. */
const CLEAR_FOR = 0.24;

/** It is dark in the machine, whatever the page is. */
const paper = PAPERS.dark;

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/** The tray under the chute: what falls in it, how that opens, and the toy it leaves. */
export function makeBay() {
  let load: Load = { kind: "none" };
  let clearing = 0;
  let dots: Dot[] = [];
  let cast: { readonly look: Look; readonly cell: number; readonly toy: Sprite } | null = null;

  const castOf = (look: Look, width: number) => {
    const cell = width < 120 ? 4 : 5;
    if (cast?.look !== look || cast.cell !== cell) {
      cast = { look, cell, toy: paintToy(look.toy, look.plastic, paper, cell) };
    }
    return cast.toy;
  };

  const burst = ({ x, y }: Entry, radius: number) => {
    dots = Array.from({ length: DOTS }, (_, at) => {
      const turn = -Math.PI * (-0.1 + (1.2 * at) / DOTS);
      const speed = 130 + ((at * 37) % 100) * 1.9;
      return {
        x: x + Math.cos(turn) * radius * 0.7,
        y: y + Math.sin(turn) * radius * 0.7,
        vx: Math.cos(turn) * speed,
        vy: Math.sin(turn) * speed,
        life: 0.4 + ((at * 53) % 100) / 300,
        tone: 1 + (at % 3),
      };
    });
  };

  return {
    busy: () => load.kind === "capsule" || clearing > 0 || dots.length > 0 || isOpening(load),
    /** Tips out what the last turn left. */
    clear() {
      clearing = load.kind === "none" ? 0 : CLEAR_FOR;
    },
    drop(look: Look, entry: Entry, half: number) {
      const ball = makeBall(look, entry.x, entry.y, entry.angle);
      const reach = Math.max(half - 3, look.radius + 1);
      const world = { balls: [ball], solids: [floorAt(0), wallAt(-reach, 1), wallAt(reach, -1)] };
      clearing = 0;
      load = { kind: "capsule", ball, world, landed: 0 };
    },
    /** Seconds since the capsule first touched the tray. */
    landedFor: () => (load.kind === "capsule" ? load.landed : 0),
    open() {
      if (load.kind !== "capsule") return;
      const { look, x, y, angle } = load.ball;
      const from = { x, y, angle: Math.atan2(Math.sin(angle), Math.cos(angle)) };
      load = { kind: "toy", look, from, open: 0 };
      burst(from, look.radius);
    },
    /** Lays out an open capsule and its toy at once. */
    show(look: Look) {
      clearing = 0;
      dots = [];
      load = { kind: "toy", look, from: { x: 0, y: -look.radius, angle: 0 }, open: 1 };
    },
    step() {
      if (clearing > 0) {
        clearing -= STEP;
        if (clearing <= 0) load = { kind: "none" };
      }
      if (load.kind === "capsule") {
        step(load.world);
        if (load.landed > 0 || load.ball.y + load.ball.radius > -0.5) load.landed += STEP;
      }
      if (load.kind === "toy") load.open = Math.min(1, load.open + STEP / OPEN_FOR);
      for (const spark of dots) {
        spark.vy += DOT_PULL * STEP;
        spark.x += spark.vx * STEP;
        spark.y += spark.vy * STEP;
        spark.life -= STEP;
      }
      dots = dots.filter((spark) => spark.life > 0);
    },
    paint(to: Surface, scenery: Scenery) {
      to.pixels.set(scenery.back.pixels);
      const middle = to.width / 2;
      const floor = to.height - FLOOR;
      const sunk = clearing > 0 ? (1 - clearing / CLEAR_FOR) ** 2 * 70 : 0;
      if (load.kind === "capsule") {
        const { look, x, y, angle } = load.ball;
        const size = spriteSize(look.radius);
        const capsule = makeSprite(size, size);
        paintCapsule(look, angle, paper, capsule.pixels);
        stamp(to, capsule, middle + x, floor + y + sunk);
      }
      if (load.kind === "toy") paintOpen(to, load, castOf(load.look, to.width), floor + sunk);
      for (const { x, y, tone, life } of dots) {
        const colour = load.kind === "toy" ? (load.look.plastic.tones[tone] ?? 0) : 0;
        const size = Math.min(3, 1 + Math.floor(life / 0.16));
        for (let at = 0; at < size * size; at++) {
          const dx = at % size;
          dot(to, Math.round(middle + x) + dx, Math.round(floor + y) + (at - dx) / size, colour);
        }
      }
      stamp(to, scenery.lip, middle, to.height - scenery.lip.height / 2);
    },
  };
}

export const makeScenery = (width: number, height: number) => ({
  back: paintBay(width, height),
  lip: paintLip(width),
});
type Scenery = ReturnType<typeof makeScenery>;

const isOpening = (load: Load) => load.kind === "toy" && load.open < 1;

/** The coloured half tips to one side, the clear half to the other, and the toy stands between. */
function paintOpen(
  to: Surface,
  { look, from, open }: Extract<Load, { kind: "toy" }>,
  toy: Sprite,
  floor: number,
): void {
  const { radius } = look;
  const middle = to.width / 2;
  const aside = Math.min(middle - radius - 2, toy.width / 2 + radius * 0.5);
  const share = easeOut(open);
  const arc = Math.sin(Math.PI * open);
  const cup = paintHalf(look, mix(from.angle, -0.42, share), paper, "cup");
  const dome = paintHalf(look, mix(from.angle, 1.95, share), paper, "dome");
  const rest = floor - radius;
  stamp(to, cup, middle + mix(from.x, -aside, share), mix(floor + from.y, rest, share));
  stamp(
    to,
    dome,
    middle + mix(from.x, aside, share),
    mix(floor + from.y, rest, share) - arc * radius * 1.8,
  );
  const grown = Math.min(1, 0.3 + 0.9 * share);
  const foot = floor + 3 - arc * 34;
  stamp(to, toy, middle + mix(from.x, 0, share), foot - (toy.height * grown) / 2, grown);
}
