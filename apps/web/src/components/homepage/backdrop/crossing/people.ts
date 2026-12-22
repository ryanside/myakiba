import { ARMS, CLOTHES, LEGS } from "./clothes";
import type { ClothesName } from "./clothes";
import { HEADS } from "./heads";
import type { HeadName } from "./heads";
import { FOOT, Sprite, grey, hex } from "./sprite";
import type { Facing, Inks, Theme } from "./sprite";
import { THINGS } from "./things";
import type { ThingName } from "./things";

/** Greys run from 0, black, to 255, white. */
type Look = {
  readonly head: HeadName;
  readonly hair: number;
  readonly hat?: number;
  readonly clothes: ClothesName;
  readonly cloth: number;
  readonly second?: number;
  readonly bottom: number;
  readonly shoes: number;
  readonly legs?: keyof typeof LEGS;
  readonly small?: true;
  readonly extra?: "parasol" | "case" | "pack";
};

const LOOKS = {
  puffer: {
    head: "short",
    hair: 24,
    clothes: "jacket",
    cloth: 30,
    second: 62,
    bottom: 112,
    shoes: 236,
  },
  trench: { head: "long", hair: 30, clothes: "coat", cloth: 226, bottom: 34, shoes: 24 },
  hoodie: {
    head: "phones",
    hair: 40,
    hat: 214,
    clothes: "hoodie",
    cloth: 150,
    bottom: 28,
    shoes: 240,
  },
  student: {
    head: "bob",
    hair: 22,
    clothes: "cardigan",
    cloth: 44,
    second: 20,
    bottom: 132,
    shoes: 22,
    legs: "bare",
  },
  office: { head: "short", hair: 60, clothes: "suit", cloth: 58, bottom: 52, shoes: 16 },
  tails: {
    head: "tails",
    hair: 26,
    clothes: "cardigan",
    cloth: 232,
    second: 40,
    bottom: 34,
    shoes: 20,
    legs: "bare",
  },
  cap: {
    head: "cap",
    hair: 34,
    hat: 236,
    clothes: "jacket",
    cloth: 206,
    second: 40,
    bottom: 30,
    shoes: 214,
    extra: "pack",
  },
  knit: { head: "beanie", hair: 52, hat: 104, clothes: "coat", cloth: 36, bottom: 172, shoes: 26 },
  tote: { head: "bun", hair: 34, clothes: "hoodie", cloth: 238, bottom: 74, shoes: 28 },
  parasol: {
    head: "long",
    hair: 74,
    clothes: "dress",
    cloth: 172,
    bottom: 40,
    shoes: 30,
    legs: "bare",
    extra: "parasol",
  },
  traveller: {
    head: "cap",
    hair: 86,
    hat: 34,
    clothes: "hoodie",
    cloth: 66,
    bottom: 188,
    shoes: 30,
    extra: "case",
  },
  scarf: {
    head: "beanie",
    hair: 34,
    hat: 240,
    clothes: "jacket",
    cloth: 122,
    second: 232,
    bottom: 26,
    shoes: 20,
  },
  black: { head: "long", hair: 20, clothes: "coat", cloth: 28, bottom: 24, shoes: 226 },
  cream: { head: "bob", hair: 66, clothes: "hoodie", cloth: 214, bottom: 48, shoes: 236 },
  music: {
    head: "phones",
    hair: 24,
    hat: 60,
    clothes: "jacket",
    cloth: 240,
    second: 30,
    bottom: 36,
    shoes: 26,
  },
  camel: { head: "short", hair: 30, clothes: "coat", cloth: 166, bottom: 30, shoes: 22 },
  twin: { head: "tails", hair: 92, clothes: "hoodie", cloth: 34, bottom: 196, shoes: 236 },
  driver: { head: "cap", hair: 22, hat: 120, clothes: "coat", cloth: 70, bottom: 26, shoes: 230 },
  plain: { head: "short", hair: 20, clothes: "hoodie", cloth: 242, bottom: 96, shoes: 30 },
  maid: {
    head: "maid",
    hair: 36,
    clothes: "dress",
    cloth: 26,
    bottom: 30,
    shoes: 18,
    legs: "bare",
  },
  child: {
    head: "cap",
    hair: 28,
    hat: 246,
    clothes: "jacket",
    cloth: 238,
    second: 90,
    bottom: 44,
    shoes: 30,
    small: true,
  },
  sister: {
    head: "bob",
    hair: 38,
    clothes: "coat",
    cloth: 92,
    bottom: 230,
    shoes: 26,
    small: true,
  },
} as const satisfies Record<string, Look>;

export type LookName = keyof typeof LOOKS;
export const LOOK_NAMES = Object.keys(LOOKS) as LookName[];

/** Where a head sits when it is wider or taller than the rest. */
function headShift(head: HeadName) {
  if (head === "tails") return { x: -1, y: 0 };
  return { x: 0, y: head === "bun" ? -2 : 0 };
}

/** Which legs and arms each walking frame uses, then standing still. */
const POSES = [
  { legs: 0, near: "out", far: "back" },
  { legs: 1, near: "down", far: "down" },
  { legs: 2, near: "back", far: "out" },
  { legs: 1, near: "down", far: "down" },
  { legs: 1, near: "down", far: "down" },
] as const;

export type Step = 0 | 1 | 2 | 3 | 4;

const PACK = {
  toward: `
kk
kk
gg`,
  away: `
.gggggggg.
gIIgggggGg
gIgggggggG
ggkkkkkkgG
gggggggggG
ggwggggggG
gkkkkkkkkG
gkggggggkG
gkggggggkG
.GGGGGGGG.`,
} as const;

const CASE = `
...kkkk..
....k....
....k....
....k....
....k....
.ggggggg.
gIgggggGg
gIkgkgkGg
gIkgkgkGg
gIkgkgkGg
gIkgkgkGg
gIgggggGg
.kk...kk.`;

const PARASOL = `
............w............
.........wwwkwww.........
......wwwwwkwkwwwww......
....wwwwwwwkwwkwwwwww....
..wwwwwwwwkwwwwkwwwwwww..
.wwwwwwwwwkwwwwkwwwwwwWW.
wwwwwwwwwkwwwwwwkwwwwwWWW
wwwwwwwwwkwwwwwwkwwwwWWWW
WkWWkkWWkWWkWWkWWkWWkkWkW`;

const POLE = `
k
k
k
k
k
k
k
k
k
k
k
k`;

const CROPPED = { clothes: [3, 5, 7, 9, 10], legs: [2, 4, 5] } as const;

const clamp = (value: number) => Math.max(0, Math.min(255, value));

/** At night dark cloth is lifted off the black road, so a black coat still has folds. */
const worn = (value: number, theme: Theme) =>
  theme === "light" ? value : 46 + value * (202 / 255);

function inksOf(look: Look, theme: Theme): Inks {
  const tone = (value: number, by = 0) => grey(clamp(worn(value, theme) + by));
  const { hair, cloth, bottom, shoes, hat = 200, second = cloth } = look;
  const fold = cloth > 128 ? 1.25 : 1;
  return {
    h: tone(hair),
    L: tone(hair, 44),
    H: tone(hair, -14),
    s: tone(248),
    d: tone(202),
    e: grey(theme === "light" ? 20 : 18),
    g: tone(hat),
    I: tone(hat, 26),
    G: tone(hat, -34),
    c: tone(cloth),
    v: tone(cloth, 30),
    C: tone(cloth, -26 * fold),
    k: tone(cloth, cloth > 128 ? -72 : -30),
    a: tone(second),
    A: tone(second, -20),
    b: tone(bottom),
    B: tone(bottom, bottom > 128 ? -36 : -18),
    f: tone(shoes),
    w: tone(250),
    W: tone(206),
  };
}

const thingInks = (name: ThingName): Inks =>
  Object.fromEntries(Object.entries(THINGS[name].inks).map(([key, color]) => [key, hex(color)]));

const X = FOOT.x - 6;
const LEG_TOP = FOOT.y - 9;

/** Draws one person once. Steps 0 to 3 walk and 4 stands still. */
export function drawPerson(
  name: LookName,
  thing: ThingName | undefined,
  facing: Facing,
  step: Step,
  theme: Theme,
): Sprite {
  const look: Look = LOOKS[name];
  const sprite = new Sprite();
  const inks = inksOf(look, theme);
  const hold = thing && THINGS[thing].hold;
  const carried = thing && { ...THINGS[thing][facing], inks: thingInks(thing) };

  const rise = step % 2 === 1 ? 1 : 0;
  const pose = POSES[step];
  const swings = hold !== "hug";
  const short = look.small ? 3 : 0;
  const top = LEG_TOP - 9 - rise + short + (look.small ? 4 : 0);
  const legs = LEGS[look.legs ?? "trousers"][facing][pose.legs];

  const holdThing = () => {
    if (!carried) return;
    const drop = look.small ? 4 : 0;
    const sway = hold === "hang" && step === 2 ? 1 : 0;
    sprite.put(carried.rows, carried.x + sway, carried.y - rise + drop, carried.inks);
  };

  const behind = facing === "away" ? "hug" : "wear";
  if (hold === behind && thing !== "badges") holdThing();
  if (look.extra === "case") sprite.put(CASE, 4, FOOT.y - 13, inks);
  sprite.put(ARMS[swings ? pose.far : "bent"], X + 9, top + 2, inks);
  sprite.put(legs, X, LEG_TOP + short, inks, look.small ? CROPPED.legs : []);
  sprite.put(CLOTHES[look.clothes][facing], X, top, inks, look.small ? CROPPED.clothes : []);
  if (look.extra === "pack") {
    if (facing === "away") sprite.put(PACK.away, X + 1, top + 1, inks);
    else sprite.put(PACK.toward, X + 2, top + 1, inks);
  }
  if (facing === "toward" && hold === "hug") holdThing();
  if (thing === "badges") holdThing();
  const pulls = hold === "hang" || look.extra === "case";
  const free = swings ? pose.near : "bent";
  sprite.put(ARMS[pulls ? "down" : free], X - 1, top + 2, inks);

  const shift = headShift(look.head);
  if (look.extra === "parasol") sprite.put(POLE, X + 11, top - 9, inks);
  sprite.put(HEADS[look.head][facing], X + 1 + shift.x, top - 10 + shift.y, inks);
  if (look.extra === "parasol") sprite.put(PARASOL, X - 5, top - 15, inks);
  if (hold === "hang" || (thing === "poster" && facing === "away")) holdThing();
  sprite.outline(theme === "light" ? 0.34 : 0.16);
  return sprite;
}

/** Draws a thing on its own, in the top left corner. */
export function drawThing(name: ThingName, theme: Theme): Sprite {
  const sprite = new Sprite();
  sprite.put(THINGS[name].toward.rows, 9, 8, thingInks(name));
  sprite.outline(theme === "light" ? 0.34 : 0.16);
  return sprite;
}
