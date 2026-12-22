import { currentHeap } from "../backdrop/capsules/heap";
import { PAPERS, PLASTICS, themeNow } from "../backdrop/capsules/palette";
import { STEP } from "../backdrop/capsules/physics";
import { PIXEL } from "../backdrop/capsules/scene";
import type { Look } from "../backdrop/capsules/sprite";
import { TOYS } from "../backdrop/capsules/toys";
import { makeBay, makeScenery } from "./bay";
import type { Entry } from "./bay";
import { FLOOR } from "./bay-art";
import { COINS_HEIGHT, coinsWidth, paintCoin, paintCoins } from "./coin-art";
import type { Pitch } from "./coin-art";
import { paintCrank } from "./crank-art";
import { advance, canTurn, finish, turn } from "./rules";
import { makeSurface } from "./surface";
import { currentVisit, updateVisit } from "./visit";

export type Parts = {
  /** What the crank has to fit in. */
  readonly button: HTMLElement;
  readonly crank: HTMLCanvasElement;
  readonly coins: HTMLCanvasElement;
  readonly bay: HTMLCanvasElement;
};

export type Show = {
  readonly turn: () => void;
  /** Leans the crank towards a turn while someone is about to make one. */
  readonly lean: (on: boolean) => void;
  readonly stop: () => void;
};

const LONGEST_FRAME = 1 / 20;
const PAY_FOR = 0.34;
const TURN_FROM = 0.2;
const CLICKS = 4;
const CLICK_EVERY = 0.2;
const RELEASE_AT = TURN_FROM + CLICKS * CLICK_EVERY + 0.02;
/** How long a capsule rocks in the tray before it opens, and its toy is shown before the next. */
const ROCK_FOR = 0.4;
const OPEN_FOR = 0.6;
const LEAN = 0.16;
const STIFF = 260;
const DAMP = 13;
const LARGEST_CRANK = 52;
/** The width at which the coins lie side by side with their count beside them. */
const WIDE_COINS = 420;

/** The crank's angle in a turn: a quarter at a time, each slow to start and quick into its click. */
function turned(elapsed: number): number {
  const at = Math.min(CLICKS, Math.max(0, (elapsed - TURN_FROM) / CLICK_EVERY));
  const whole = Math.floor(at);
  const part = at - whole;
  return ((whole + part * part * (2.2 - 1.2 * part)) * Math.PI) / 2;
}

/** A capsule for when the page has no heap to take one from. */
const spare = (coins: number): Look => ({
  radius: 18,
  plastic: PLASTICS[coins % PLASTICS.length] ?? PLASTICS[0],
  toy: coins % TOYS.length,
  lean: 0.3,
});

/** Plays the visit's turns on the machine's three canvases, and moves each turn on as it plays. */
export function runShow({ button, crank, coins, bay }: Parts, still: boolean): Show {
  const tray = makeBay();
  let paper = PAPERS[themeNow()];
  let coin = paintCoin(paper);
  let crankFace = makeSurface(crank, 1, 1);
  let coinFace = makeSurface(coins, 1, 1);
  let bayFace = makeSurface(bay, 1, 1);
  let scenery = makeScenery(1, 1);
  let radius = 0;
  let pitch: Pitch = 21;
  let frame = 0;
  let last = 0;
  let owed = 0;
  let onScreen = false;
  let noticed = false;
  /** Seconds since this turn, or since this part of it, began. */
  let elapsed = 0;
  let clicked = CLICKS;
  let tilt = 0;
  let tiltSpeed = 0;
  let leaning = false;

  const span = () => {
    const { left, right } = bay.getBoundingClientRect();
    return [left, right] as const;
  };

  const paint = () => {
    const visit = currentVisit();
    const turning = visit.phase.kind === "turning";
    if (crankFace) {
      paintCrank(crankFace, radius, (turning ? turned(elapsed) : 0) + tilt, paper);
      crankFace.show();
    }
    if (coinFace) {
      const paid = turning ? Math.min(1, elapsed / PAY_FOR) : 1;
      if (paid < 1) paintCoins(coinFace, coin, pitch, visit.coins + 1, paid, paper);
      else paintCoins(coinFace, coin, pitch, visit.coins, 0, paper);
      coinFace.show();
    }
    if (bayFace) {
      tray.paint(bayFace, scenery);
      bayFace.show();
    }
  };

  const moveOn = () => {
    elapsed = 0;
    updateVisit(advance);
  };

  const release = (prize: Look) => {
    const heap = currentHeap();
    const offers = heap?.offers(...span()) ?? [];
    const ball = offers.find((other) => other.look === prize) ?? offers[0];
    const spot = ball ? heap?.release(ball) : null;
    const box = bay.getBoundingClientRect();
    const entry: Entry =
      ball && spot
        ? {
            x: (spot.x - (box.left + box.right) / 2) / PIXEL,
            y: (spot.y - box.bottom) / PIXEL + FLOOR,
            angle: ball.angle,
          }
        : { x: 0, y: -box.height / PIXEL - prize.radius, angle: 0.4 };
    if (still) tray.show(prize);
    else tray.drop(prize, entry, box.width / PIXEL / 2);
  };

  const step = () => {
    const { phase } = currentVisit();
    elapsed += STEP;
    if (phase.kind === "turning") {
      const at = Math.min(CLICKS, Math.floor((elapsed - TURN_FROM) / CLICK_EVERY));
      if (at > clicked) {
        clicked = at;
        tiltSpeed += 1.6;
        currentHeap()?.stir(...span());
      }
      if (elapsed > RELEASE_AT) {
        release(phase.prize);
        moveOn();
      }
    } else if (phase.kind === "falling" && tray.landedFor() > ROCK_FOR) {
      tray.open();
      moveOn();
    } else if (phase.kind === "opening" && elapsed > OPEN_FOR) {
      moveOn();
    }
    const aim = leaning && canTurn(currentVisit()) ? LEAN : 0;
    tiltSpeed += ((aim - tilt) * STIFF - tiltSpeed * DAMP) * STEP;
    tilt += tiltSpeed * STEP;
    tray.step();
  };

  const busy = () => {
    const { kind } = currentVisit().phase;
    const midTurn = kind === "turning" || kind === "falling" || kind === "opening";
    const aim = leaning && canTurn(currentVisit()) ? LEAN : 0;
    return midTurn || tray.busy() || Math.abs(aim - tilt) + Math.abs(tiltSpeed) > 0.01;
  };

  const run = (now: number) => {
    frame = 0;
    if (!onScreen) return;
    owed += Math.min(LONGEST_FRAME, Math.max(0, now - last) / 1000);
    last = now;
    for (; owed >= STEP; owed -= STEP) step();
    paint();
    if (busy()) frame = requestAnimationFrame(run);
  };

  const start = () => {
    if (still || !onScreen || frame !== 0) return;
    last = performance.now();
    frame = requestAnimationFrame(run);
  };

  const fit = () => {
    const room = button.clientWidth;
    const width = Math.ceil(bay.clientWidth / PIXEL);
    const height = Math.ceil(bay.clientHeight / PIXEL);
    if (width === 0 || room === 0) return;
    radius = Math.min(LARGEST_CRANK, Math.floor((room / PIXEL - 14) / 2));
    crankFace = makeSurface(crank, radius * 2, radius * 2);
    crank.style.width = `${radius * 2 * PIXEL}px`;
    pitch = (coins.parentElement?.parentElement?.clientWidth ?? 0) < WIDE_COINS ? 12 : 21;
    coinFace = makeSurface(coins, coinsWidth(pitch), COINS_HEIGHT);
    coins.style.width = `${coinsWidth(pitch) * PIXEL}px`;
    bayFace = makeSurface(bay, width, height);
    scenery = makeScenery(width, height);
    paint();
  };

  const shown = () => {
    const { phase } = currentVisit();
    if (phase.kind !== "ready") tray.show(phase.prize);
  };

  updateVisit(finish);
  shown();

  const resized = new ResizeObserver(fit);
  const themed = new MutationObserver(() => {
    paper = PAPERS[themeNow()];
    coin = paintCoin(paper);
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
  resized.observe(bay);
  resized.observe(button);
  themed.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  seen.observe(bay);

  return {
    turn() {
      const offered = currentHeap()
        ?.offers(...span())
        .map((ball) => ball.look);
      const before = currentVisit();
      updateVisit((visit) => turn(visit, offered?.length ? offered : [spare(visit.coins)]));
      const { phase } = currentVisit();
      if (currentVisit() === before || phase.kind === "ready") return;
      if (still) {
        release(phase.prize);
        updateVisit(finish);
        paint();
        return;
      }
      elapsed = 0;
      clicked = 0;
      tray.clear();
      start();
    },
    lean(on) {
      leaning = on;
      start();
    },
    stop() {
      cancelAnimationFrame(frame);
      resized.disconnect();
      themed.disconnect();
      seen.disconnect();
      updateVisit(finish);
    },
  };
}
