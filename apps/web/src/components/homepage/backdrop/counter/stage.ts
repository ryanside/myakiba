import type { Pen, Point } from "../train/pixels";
import { box } from "../train/pixels";
import { CLERK, drawArm, drawClerk, drawScanner } from "./clerk";
import type { Pose } from "./clerk";
import { pictureFor } from "./goods";
import type { Picture } from "./figures";
import type { GoodName } from "./goods";
import { BOARD, bagMouth } from "./layout";
import type { Shop } from "./layout";
import type { Palette } from "./palette";
import { pileOf } from "./round";
import type { Moment, Trip } from "./round";
import { BAG, DISPLAY, bagPictures, drawDisplay, drawPointCard, drawTill, drawTray } from "./till";
import type { DisplayLamps } from "./till";

type Seen = {
  readonly name: GoodName;
  readonly x: number;
  readonly foot: number;
  readonly trip: Trip;
};

/** How each thing of a pile sits in the bag: the last ones rest on top and look out. */
const PACKED = [
  { aside: 0, up: 0 },
  { aside: 13, up: 24 },
  { aside: -3, up: 0 },
] as const;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/** Where a thing stands now: `x` is its left side, `foot` the row it stands on. */
function placeOf(shop: Shop, name: GoodName, index: number, trip: Trip): Seen {
  const { width, height } = pictureFor(name);
  const { left, right } = shop.pile;
  const seats = [left, Math.round((left + right - width) / 2) + 6, right - width];
  const seat = seats[index] ?? left;
  const packed = PACKED[index] ?? PACKED[2];
  const bagged = shop.bag + BAG.width / 2 - width / 2 + packed.aside;
  const x = mix(mix(seat, shop.scan - width, trip.toScan), bagged, trip.toBag);
  const stand = shop.back + 18 + index * 4;
  /* A tall carton goes in behind the bag's front before it would touch the board overhead. */
  const above = Math.max(bagMouth(shop), shop.shelf + BOARD + 2 + height);
  const lift = Math.min(1, trip.toBag * 1.7);
  const lifted = mix(mix(stand, shop.back + 24, trip.toScan), above, lift);
  const inside = mix(lifted, shop.back + 21 - packed.up, trip.fall);
  return { name, x: Math.round(x), foot: Math.round(inside + (1 - trip.placed) * 90), trip };
}

function drawGood(pen: Pen, { name, x, foot }: Seen) {
  const { image, height } = pictureFor(name);
  pen.drawImage(image, x, foot - height);
}

const seenIn = (shop: Shop, round: number, trips: readonly Trip[]): readonly Seen[] =>
  trips.map((trip, i) => placeOf(shop, pileOf(round)[i] ?? "cat", i, trip));

/** The polished counter gives back what stands on it. */
function drawReflection(pen: Pen, { name, x, foot }: Seen, shop: Shop) {
  const { image, height } = pictureFor(name);
  if (foot < shop.back + 8) return;
  pen.save();
  pen.beginPath();
  pen.rect(0, shop.back, shop.width, shop.edge - 5 - shop.back);
  pen.clip();
  pen.globalAlpha = 0.16;
  pen.scale(1, -1);
  pen.drawImage(image, x, -foot - height);
  pen.restore();
}

/** How far below the clerk's shoulders the scanner points at a thing's middle. */
function aimAt({ name, foot }: Seen, shop: Shop): number {
  const middle = foot - pictureFor(name).height / 2;
  return Math.round(
    Math.max(20, Math.min(40, middle - (shop.back + 6 - CLERK.height + CLERK.shoulder))),
  );
}

function poseOf(
  moment: Moment,
  shop: Shop,
  busy: Seen | undefined,
  look: number,
  blink: boolean,
): Pose {
  const bow = Math.round(moment.bow * 11);
  const rest: Pose = { mood: blink ? "shut" : "open", look, bow, left: [-9, 37], right: [9, 37] };
  if (moment.take > 0) {
    const [x, y] = [shop.tray + 20 - shop.clerk, shop.edge - 15 - (shop.back - 34)];
    return { ...rest, look: -1, left: [mix(-9, x, moment.take), mix(37, y, moment.take)] };
  }
  if (moment.message === "thanks") return { ...rest, mood: "glad" };
  if (!busy) return rest;
  const { toBag, fall } = busy.trip;
  if (toBag > 0 && fall < 1) {
    const reach = Math.max(2, Math.min(28, busy.x + 7 - shop.clerk));
    return { ...rest, look: 1, right: [reach, 34 - Math.min(1, toBag * 1.7) * 14] };
  }
  if (fall >= 1) return rest;
  return { ...rest, look: -1, left: [-19, aimAt(busy, shop) + 4], right: [-1, 36] };
}

export type Watch = { readonly look: number; readonly blink: boolean };

export function drawStage(
  pen: Pen,
  palette: Palette,
  shop: Shop,
  moment: Moment,
  round: number,
  { look, blink }: Watch,
  lamps?: DisplayLamps,
) {
  pen.clearRect(0, 0, shop.width, shop.height);
  const seen = seenIn(shop, round, moment.trips);
  const coming = seenIn(shop, round + 1, moment.next);
  const busy = moment.busy === undefined ? undefined : seen[moment.busy];
  const pose = poseOf(moment, shop, busy, look, blink);
  const at: Point = [shop.clerk, shop.back + 6 - CLERK.height];
  pen.save();
  pen.beginPath();
  pen.rect(0, 0, shop.width, shop.back - 1);
  pen.clip();
  drawClerk(pen, palette, at, pose);
  pen.restore();
  drawTill(pen, palette, {
    x: shop.till,
    y: shop.back + 14,
    paper: moment.paper,
    pole: shop.display.top + DISPLAY.height,
  });
  const { left, top } = shop.display;
  if (lamps) lamps.draw(pen, palette, left, top, moment);
  else drawDisplay(pen, palette, left, top, moment);
  drawArm(pen, palette, at, pose, "right");
  if (moment.take === 0) drawArm(pen, palette, at, pose, "left");
  const waiting = seen.filter(({ trip }) => trip.toBag === 0);
  const packed = moment.fresh === undefined ? seen.filter(({ trip }) => trip.toBag > 0) : [];
  drawBag(pen, shop, packed.toReversed(), moment);
  const things = [...waiting.filter((good) => good !== busy), ...coming];
  for (const good of things) drawReflection(pen, good, shop);
  for (const good of things) drawGood(pen, good);
  if (busy && busy.trip.toBag === 0) {
    drawReflection(pen, busy, shop);
    drawGood(pen, busy);
    drawBeam(pen, palette, shop, busy, at, moment.beam);
  }
  drawTray(pen, shop.tray, shop.edge - 20, moment.money);
  if (moment.take > 0) drawArm(pen, palette, at, pose, "left");
  if (moment.card > 0) {
    drawPointCard(pen, shop.card, shop.edge - 18 + Math.round((1 - moment.card) * 80));
  }
}

/** The bag and what is in it. Carried off it goes down past us, and the next one opens out. */
function drawBag(pen: Pen, shop: Shop, packed: readonly Seen[], { away, fresh = 1 }: Moment) {
  const gone = Math.round(away * 130);
  const foot = shop.back + 24;
  const { back, front } = bagPictures();
  const put = ({ image, width, height }: Picture) => {
    const tall = Math.round(height * fresh);
    pen.drawImage(image, shop.bag, foot + gone - tall, width, tall);
  };
  put(back);
  for (const good of packed) drawGood(pen, { ...good, foot: good.foot + gone });
  put(front);
  if (gone > 0) return;
  for (const high of [7, 3]) {
    box(pen, "rgb(232 48 42 / 0.12)", shop.bag, foot, BAG.width, Math.round(high * fresh));
  }
}

/** The scanner in the clerk's hand, and its red line across the thing. */
function drawBeam(pen: Pen, palette: Palette, shop: Shop, busy: Seen, at: Point, beam: number) {
  const x = shop.clerk - 27;
  const y = at[1] + CLERK.shoulder + aimAt(busy, shop) - 4;
  if (beam > 0) {
    const long = Math.round((x - busy.x - 1) * beam);
    box(pen, "rgb(255 30 30 / 0.28)", x - long, y + 1, long, 4);
    box(pen, "#ff2222", x - long, y + 2, long, 2);
    box(pen, "#ffc0b8", x - long + 3, y + 2, Math.max(0, long - 6), 1);
  }
  drawScanner(pen, palette, x, y);
}
