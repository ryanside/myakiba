import { pools, shine } from "../train/light";
import { box } from "../train/pixels";
import type { Pen, Point } from "../train/pixels";
import { drawArm, drawClerk, drawFingers } from "./clerk";
import { GOODS, drawGood } from "./goods";
import type { Palette } from "./palette";
import { orderOf } from "./round";
import type { Moment } from "./round";
import { BAG, TILL, drawBagSide, drawTill } from "./till";

/** The clerk and everything on the counter, in art pixels. It stands on the section's bottom. */
export const GROUP = { width: 124, height: 78 } as const;

/** Where the counter's top starts at the back, where things stand on it, and its front edge. */
const BACK = 48;
const FOOT = 57;
const EDGE = 62;

const BAG_AT = 45;
const TILL_AT = 84;
const MOUTH = FOOT - BAG.height;

/** The working hand's place on the bag between two things. */
const REST: Point = [BAG_AT + 5, MOUTH];

/** The middle of each thing as it waits and once it is bagged, how far it then looks out, and
    where on its top the hand takes it, from its middle. */
const PLACES = [
  { waits: 32, bagged: BAG_AT + 20, out: 9, grip: 0 },
  { waits: 15, bagged: BAG_AT + 12, out: 6, grip: 5 },
] as const;

const ease = (value: number) => {
  const t = Math.min(1, Math.max(0, value));
  return t * t * (3 - 2 * t);
};
const mix = (from: number, to: number, share: number) => from + (to - from) * share;
const between = (from: Point, to: Point, share: number): Point => [
  mix(from[0], to[0], share),
  mix(from[1], to[1], share),
];

/** When a thing leaves the counter and when it is let go in the bag, as shares of its whole way. */
const LIFTED = 0.24;
const DROPPED = 0.78;

/** Where each thing of the round is by the middle of its top edge, and where the hand is. */
export function placesAt({ round, bagged, share }: Moment) {
  const order = orderOf(round);
  let hand = REST;
  const things = PLACES.map(({ waits, bagged: x, out, grip }, i) => {
    const name = order[i] ?? order[0];
    const from: Point = [waits, FOOT - GOODS[name].height];
    const into: Point = [x, MOUTH - out];
    if (i < bagged) return { name, at: into };
    if (i > bagged || share === 0) return { name, at: from };
    /* It goes up faster than across, to clear the bag's side. */
    const lifted: Point = [
      mix(from[0], x, ease((share - LIFTED) / 0.38)),
      mix(from[1], MOUTH - 16, ease((share - LIFTED) / 0.28)),
    ];
    const at = between(lifted, into, ease((share - 0.63) / (DROPPED - 0.63)));
    const near = ease(share / LIFTED) * (1 - ease((share - DROPPED) / (1 - DROPPED)));
    hand = between(REST, [at[0] + grip, at[1]], near);
    return { name, at };
  });
  return { things, hand };
}

/** The plain counter from edge to edge, with one pool of light under the group by night. */
export function drawCounter(pen: Pen, palette: Palette, width: number) {
  const { height } = GROUP;
  const deep = EDGE - BACK;
  box(pen, palette.top, 0, BACK, width, deep);
  box(pen, palette.lip, 0, EDGE, width, 3);
  box(pen, palette.front, 0, EDGE + 3, width, height - EDGE - 3);
  if (!palette.light) return;
  const pool = pools([width / 2], FOOT, { flat: 34, across: 52, down: 14 });
  shine(pen, { x: 0, y: BACK, width, height: deep }, palette.light, pool);
}

export function drawGroup(pen: Pen, palette: Palette, moment: Moment) {
  const { bagged, share } = moment;
  const { things, hand } = placesAt(moment);
  /* A thing on its way is already behind the bag's front. */
  const inBag = share > 0 ? bagged + 1 : bagged;
  const standing = share < LIFTED ? bagged : bagged + 1;
  const sold = share > DROPPED ? bagged + 1 : bagged;
  const total = things.slice(0, sold).reduce((sum, { name }) => sum + GOODS[name].price, 0);

  pen.clearRect(0, 0, GROUP.width, GROUP.height);
  pen.save();
  pen.beginPath();
  pen.rect(0, 0, GROUP.width, BACK);
  pen.clip();
  drawClerk(pen, palette);
  pen.restore();

  box(pen, palette.shadow, BAG_AT + 2, FOOT, BAG.width, 2);
  box(pen, palette.shadow, TILL_AT + 2, FOOT, TILL.width, 2);
  for (const { at } of things.slice(standing)) box(pen, palette.shadow, at[0] - 6, FOOT, 16, 2);
  drawTill(pen, palette, TILL_AT, FOOT, total);
  drawBagSide(pen, "back", BAG_AT, FOOT);
  for (const { name, at } of things.slice(0, bagged)) drawGood(pen, name, at);
  drawArm(pen, palette, hand);
  for (const { name, at } of things.slice(bagged, inBag)) drawGood(pen, name, at);
  drawBagSide(pen, "front", BAG_AT, FOOT);
  for (const { name, at } of things.slice(inBag)) drawGood(pen, name, at);
  drawFingers(pen, palette, hand);
}
