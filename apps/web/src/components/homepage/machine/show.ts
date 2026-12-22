import { currentHeap } from "../backdrop/capsules/heap";
import { themeNow } from "../backdrop/capsules/palette";
import { STEP } from "../backdrop/capsules/physics";
import { PIXEL } from "../backdrop/capsules/scene";
import type { Look } from "../backdrop/capsules/sprite";
import { ARRIVED } from "../backdrop/capsules/stage";
import { makeSurface } from "../backdrop/capsules/surface";
import { makeCabinet } from "./cabinet-art";
import { makeChute } from "./chute";
import type { Plan } from "./plan";
import { COINS, advance, canTurn, finish, turn } from "./rules";
import { makeStock } from "./stock";
import { currentVisit, updateVisit } from "./visit";

export type Show = {
  readonly turn: () => void;
  /** Leans the crank towards a turn while someone is about to make one. */
  readonly lean: (on: boolean) => void;
  readonly press: (on: boolean) => void;
  readonly stop: () => void;
};

const LONGEST_FRAME = 1 / 20;
const PAY_FOR = 0.5;
const TURN_FROM = 0.42;
const CLICKS = 4;
const CLICK_EVERY = 0.22;
const RELEASE_AT = TURN_FROM + CLICKS * CLICK_EVERY;
/** How long a capsule is out of sight between the window and the chute. */
const WORKS_FOR = 0.3;
const ARRIVE_FOR = 0.45;
const LEAN = 0.16;
const STIFF = 260;
const DAMP = 13;

/** The crank's angle in a turn: a quarter at a time, each slow to start and quick into its click. */
function turned(elapsed: number): number {
  const at = Math.min(CLICKS, Math.max(0, (elapsed - TURN_FROM) / CLICK_EVERY));
  const whole = Math.floor(at);
  const part = at - whole;
  return ((whole + part * part * (2.2 - 1.2 * part)) * Math.PI) / 2;
}

/** Plays the visit's turns on the machine's canvas, and moves each turn on as it plays. */
export function runShow(
  canvas: HTMLCanvasElement,
  hatch: HTMLElement,
  plan: Plan,
  still: boolean,
): Show {
  updateVisit(finish);
  const face = makeSurface(canvas, plan.width, plan.height);
  const stock = makeStock(plan.glass, COINS - currentVisit().coins);
  const chute = makeChute(plan, hatch);
  let cabinet = makeCabinet(plan, themeNow());
  let frame = 0;
  let last = 0;
  let owed = 0;
  let onScreen = false;
  let noticed = false;
  /** Seconds since this turn, or since this part of it, began. */
  let elapsed = 0;
  let clicked = CLICKS;
  let entered = true;
  let arriving = 1;
  let tilt = 0;
  let tiltSpeed = 0;
  let leaning = false;
  let pressed = false;

  const phaseNow = () => currentVisit().phase;
  const isTurning = () => phaseNow().kind === "turning";
  const isMidTurn = () => !canTurn(currentVisit()) && phaseNow().kind !== "empty";
  const aim = () => (leaning && canTurn(currentVisit()) ? LEAN : 0);

  const paint = () => {
    if (!face) return;
    const { phase, coins, shelf } = currentVisit();
    const { paper } = cabinet;
    const pose = {
      angle: (isTurning() ? turned(elapsed) : 0) + tilt,
      pressed: pressed && canTurn(currentVisit()),
      coins,
      paid: isTurning() ? Math.min(1, elapsed / PAY_FOR) : 1,
      shelf,
      arriving: phase.kind === "ready" ? null : { toy: phase.prize.toy, part: arriving },
    };
    cabinet.paint(face, pose, {
      inside(to) {
        stock.paint(to, paper);
        chute.paintInside(to, paper);
      },
      before: (to) => chute.paintInFront(to, paper, canvas.getBoundingClientRect().top / PIXEL),
    });
    face.show();
  };

  const moveOn = () => {
    elapsed = 0;
    updateVisit(advance);
  };

  const deliver = (look: Look, y: number, angle: number) => {
    const { left, top } = canvas.getBoundingClientRect();
    const spot = { x: left / PIXEL + plan.hatch, y: top / PIXEL + y, angle };
    return currentHeap()?.receive(look, spot) ?? ARRIVED;
  };

  const step = () => {
    const { phase } = currentVisit();
    elapsed += STEP;
    if (phase.kind === "turning") {
      const at = Math.min(CLICKS, Math.floor((elapsed - TURN_FROM) / CLICK_EVERY));
      if (at > clicked) {
        clicked = at;
        tiltSpeed += 1.6;
        stock.shake();
      }
      if (elapsed > RELEASE_AT) {
        stock.release(phase.prize);
        entered = false;
        moveOn();
      }
    } else if (phase.kind === "falling") {
      if (!entered && elapsed > WORKS_FOR) {
        entered = true;
        chute.enter(phase.prize);
      }
      const stage = chute.delivery()?.stage() ?? "falling";
      if (stage !== "falling") moveOn();
    } else if (phase.kind === "opening" && chute.delivery()?.stage() === "open") {
      arriving = 0;
      moveOn();
    }
    tiltSpeed += ((aim() - tilt) * STIFF - tiltSpeed * DAMP) * STEP;
    tilt += tiltSpeed * STEP;
    arriving = Math.min(1, arriving + STEP / ARRIVE_FOR);
    stock.step();
    chute.step(deliver);
  };

  const isBusy = () =>
    isMidTurn() ||
    stock.busy() ||
    arriving < 1 ||
    Math.abs(aim() - tilt) + Math.abs(tiltSpeed) > 0.01;

  const run = (now: number) => {
    frame = 0;
    // A turn that has begun plays to its end, whether or not someone is watching.
    if (!onScreen && !isMidTurn()) return;
    owed += Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
    last = now;
    for (; owed >= STEP; owed -= STEP) step();
    paint();
    if (isBusy()) frame = requestAnimationFrame(run);
  };

  const start = () => {
    if (still || !onScreen || frame !== 0) return;
    last = performance.now();
    frame = requestAnimationFrame(run);
  };

  /** Ends a turn here and now, with its toy on the heap. */
  const conclude = () => {
    const { phase } = currentVisit();
    if (phase.kind !== "ready" && isMidTurn() && !chute.delivery()) {
      currentHeap()?.place(phase.prize);
    }
    chute.clear();
    updateVisit(finish);
  };

  const themed = new MutationObserver(() => {
    cabinet = makeCabinet(plan, themeNow());
    paint();
  });
  const seen = new IntersectionObserver(
    (entries) => {
      onScreen = entries.at(-1)?.isIntersecting ?? false;
      if (onScreen && !noticed) {
        noticed = true;
        tiltSpeed += 5;
      }
      start();
    },
    { threshold: 0.2 },
  );
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  seen.observe(canvas);
  paint();

  return {
    turn() {
      const before = currentVisit();
      updateVisit((visit) => turn(visit, stock.offers()));
      const { phase } = currentVisit();
      if (currentVisit() === before || phase.kind === "ready") return;
      chute.clear();
      if (still) {
        stock.release(phase.prize);
        stock.settle();
        conclude();
        paint();
        return;
      }
      elapsed = 0;
      clicked = 0;
      start();
    },
    lean(on) {
      leaning = on;
      start();
    },
    press(on) {
      pressed = on;
      if (!still) paint();
    },
    stop() {
      cancelAnimationFrame(frame);
      themed.disconnect();
      seen.disconnect();
      conclude();
    },
  };
}
