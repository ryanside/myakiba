import { PLASTICS, ink } from "../backdrop/capsules/palette";
import type { Ink, Theme } from "../backdrop/capsules/palette";
import type { Box } from "../backdrop/capsules/scene";
import { effectNow } from "../effect/settle";
import type { Field } from "../effect/settle";
import { blocky, toneAt } from "../backdrop/capsules/shade";
import { facing } from "../backdrop/capsules/sprite";
import { dot, makeSprite } from "../backdrop/capsules/surface";
import type { Sprite } from "../backdrop/capsules/surface";
import type { Plan } from "./plan";

type Tones = readonly Ink[];

/** What a machine is made of. It is the same white one at night, under less light. */
type Stuff = {
  readonly shell: Tones;
  readonly line: Ink;
  /** The back wall behind the capsules. */
  readonly wall: Tones;
  readonly sheen: Ink;
  /** How much darker it is where no light falls on it. */
  readonly unlit: number;
};

const STUFF = {
  light: {
    shell: PLASTICS[6].tones,
    line: ink("141414"),
    wall: [ink("8f8f92"), ink("b9b9bb"), ink("d8d8d9"), ink("efefef")],
    sheen: ink("ffffff"),
    unlit: 0.24,
  },
  dark: {
    shell: [ink("4c4c4f"), ink("8b8b8e"), ink("d4d4d3"), ink("f6f6f4")],
    line: ink("050505"),
    wall: [ink("0b0b0b"), ink("171717"), ink("2a2a2a"), ink("444444")],
    sheen: ink("8a8a8a"),
    unlit: 0.34,
  },
} as const satisfies Record<Theme, Stuff>;

const DARK = [ink("080808"), ink("151515"), ink("2a2a2a"), ink("4a4a4a")] as const;
const RUBBER = [ink("0d0d0d"), ink("1d1d1d"), ink("343434"), ink("5a5a5a")] as const;
/** The brightness of a surface that faces the viewer. */
const FLAT = 2 / 3;

type Edge = { readonly depth: number; readonly nx: number; readonly ny: number };

/** How far inside a box with round corners a pixel is, and which way the nearest side faces. */
function inside(area: Box, top: number, bottom: number, x: number, y: number): Edge {
  const middleX = (area.left + area.right) / 2;
  const middleY = (area.top + area.bottom) / 2;
  const dx = x + 0.5 - middleX;
  const dy = y + 0.5 - middleY;
  const radius = dy < 0 ? top : bottom;
  const overX = Math.abs(dx) - (area.right - area.left) / 2 + radius;
  const overY = Math.abs(dy) - (area.bottom - area.top) / 2 + radius;
  if (overX > 0 && overY > 0) {
    const away = Math.hypot(overX, overY);
    const nx = (overX / away) * Math.sign(dx);
    return { depth: radius - away, nx, ny: (overY / away) * Math.sign(dy) };
  }
  return overX > overY
    ? { depth: radius - overX, nx: Math.sign(dx), ny: 0 }
    : { depth: radius - overY, nx: 0, ny: Math.sign(dy) };
}

type Moulding = {
  readonly tones: Tones;
  readonly line: Ink;
  readonly top?: number;
  readonly bottom?: number;
  /** How wide its rounded edge is. A negative one sinks into the machine. */
  readonly bevel?: number;
  readonly level?: number;
  /** The light that falls on it, from 0 to 1, when that is not even. */
  readonly light?: Field;
  readonly unlit?: number;
};

const EVEN: Field = () => 1;

function mould(to: Sprite, area: Box, { tones, line, ...edge }: Moulding): void {
  const { top = 3, bottom = 3, bevel = 3, level = FLAT, light = EVEN, unlit = 0 } = edge;
  const half = (area.right - area.left) / 2;
  for (let y = area.top; y < area.bottom; y++) {
    for (let x = area.left; x < area.right; x++) {
      const { depth, nx, ny } = inside(area, top, bottom, x, y);
      if (depth <= 0) continue;
      if (depth < 1) {
        dot(to, x, y, line);
        continue;
      }
      const lean = Math.max(0, 1 - (depth - 1) / Math.abs(bevel)) * 0.85 * Math.sign(bevel);
      const across = (x + 0.5 - area.left) / half - 1;
      const turn = facing(nx * lean, ny * lean) - facing(0, 0);
      const lit = level - unlit * (1 - blocky(light, x, y, 8)) - 0.1 * Math.max(0, across) ** 3;
      dot(to, x, y, toneAt(tones, lit + 0.75 * turn, x, y));
    }
  }
}

function cut(from: Sprite, area: Box, top: number, bottom: number): void {
  for (let y = area.top; y < area.bottom; y++) {
    for (let x = area.left; x < area.right; x++) {
      if (inside(area, top, bottom, x, y).depth > 0) dot(from, x, y, 0);
    }
  }
}

const grown = ({ left, top, right, bottom }: Box, by: number): Box => ({
  left: left - by,
  top: top - by,
  right: right + by,
  bottom: bottom + by,
});

export const GLASS_ROUND = 15;
const CHUTE_ROUND = 12;

/** What the capsules are seen against: the window's back wall and the dark of the chute. */
export function paintBack(plan: Plan, theme: Theme): Sprite {
  const back = makeSprite(plan.width, plan.height);
  const { wall } = STUFF[theme];
  const { glass, chute } = plan;
  const fill = (area: Box, tones: Tones, light: Field) => {
    for (let y = area.top; y < area.bottom; y++) {
      for (let x = area.left; x < area.right; x++) {
        dot(back, x, y, toneAt(tones, blocky(light, x, y, 8), x, y));
      }
    }
  };
  // A lamp behind the hood shines down the window's wall.
  fill(glass, wall, (x, y) => {
    const down = (y - glass.top) / (glass.bottom - glass.top);
    const across = (x - glass.left) / (glass.right - glass.left);
    return 1 - 0.8 * down - 0.5 * Math.abs(across - 0.45);
  });
  // The room lights the chute's floor, and less of it the higher up its back.
  fill(chute, DARK, (x, y) => {
    const up = (chute.bottom - y) / (chute.bottom - chute.top);
    const out = (x + 0.5 - (chute.left + chute.right) / 2) / (chute.right - chute.left);
    return 1.15 - Math.hypot(up * 1.25, out * 1.1);
  });
  return back;
}

/** The bowed window catches light along both its sides. */
function shine(front: Sprite, glass: Box, sheen: Ink): void {
  const height = glass.bottom - glass.top;
  const line = (x: number, from: number, to: number, every: number) => {
    for (let y = Math.round(glass.top + from * height); y < glass.top + to * height; y++) {
      if (y % every === 0) dot(front, x, y, sheen);
    }
  };
  line(glass.left + 3, 0.12, 0.8, 1);
  line(glass.left + 4, 0.12, 0.8, 1);
  line(glass.left + 7, 0.12, 0.5, 1);
  line(glass.right - 4, 0.3, 0.8, effectNow() === "dither" ? 2 : 1);
}

function paintSlot(front: Sprite, slot: Box, { shell, line }: Stuff): void {
  mould(front, slot, { tones: shell, line, top: 4, bottom: 4, bevel: 3, level: 0.5 });
  const middle = (slot.left + slot.right) / 2;
  const slit = { left: middle - 2, right: middle + 2, top: slot.top + 5, bottom: slot.bottom - 5 };
  mould(front, slit, { tones: DARK, line, top: 1, bottom: 1, level: 0 });
}

function paintLock(front: Sprite, x: number, y: number, { shell, line }: Stuff): void {
  const area = { left: x - 4, right: x + 4, top: y - 4, bottom: y + 4 };
  mould(front, area, { tones: shell, line, top: 4, bottom: 4, bevel: 3, level: 0.4 });
  for (let at = -1; at < 2; at++) dot(front, x, y + at, line);
}

/** Everything in front of the capsules, with holes where they are seen. */
export function paintFront(plan: Plan, theme: Theme): Sprite {
  const front = makeSprite(plan.width, plan.height);
  const stuff = STUFF[theme];
  const { shell, line } = stuff;
  const { hood, sign, body, glass, slot, dial, chute, refund, foot } = plan;

  // It comes from the upper left, and the crank stands in its way.
  const falling: Field = (x, y) => {
    const across = (x - body.left) / (body.right - body.left);
    const down = (y - glass.bottom) / (body.bottom - glass.bottom);
    const behind = Math.hypot(x - dial.x - 9, y - dial.y - 11) - dial.radius;
    const lit = Math.min(1.5 - 1.2 * across - 0.65 * down, 0.15 + Math.max(0, behind) / 24);
    return Math.max(0, Math.min(1, lit));
  };
  mould(front, body, {
    tones: shell,
    line,
    top: 2,
    bottom: 2,
    bevel: 5,
    light: falling,
    unlit: stuff.unlit,
  });
  mould(front, grown(glass, 2), { tones: shell, line, top: 3, bottom: GLASS_ROUND + 2, bevel: 2 });
  cut(front, glass, 1, GLASS_ROUND);
  shine(front, glass, stuff.sheen);

  mould(
    front,
    { ...foot, top: foot.top + 7, bottom: foot.bottom - 2 },
    {
      tones: shell,
      line,
      top: 5,
      bottom: 3,
      bevel: 5,
      level: 0.62,
    },
  );
  const step = { left: foot.left + 2, right: foot.right - 2, top: foot.top, bottom: foot.top + 9 };
  mould(front, step, { tones: shell, line, top: 3, bottom: 1, bevel: 4 });
  for (const left of [foot.left + 4, foot.right - 18]) {
    const pad = { left, right: left + 14, top: foot.bottom - 3, bottom: foot.bottom };
    mould(front, pad, { tones: RUBBER, line, top: 0, bottom: 1, level: 0.2 });
  }

  const well = { left: dial.x - dial.radius - 3, right: dial.x + dial.radius + 3 };
  const round = dial.radius + 3;
  mould(
    front,
    { ...well, top: dial.y - round, bottom: dial.y + round },
    { tones: shell, line: shell[1] ?? line, top: round, bottom: round, bevel: -3, level: 0.55 },
  );

  mould(front, grown(chute, 3), { tones: shell, line, top: CHUTE_ROUND + 3, bottom: 6, bevel: 3 });
  cut(front, chute, CHUTE_ROUND, 3);
  const lip = { left: chute.left - 3, right: chute.right + 3 };
  mould(
    front,
    { ...lip, top: chute.bottom - 7, bottom: chute.bottom + 3 },
    { tones: shell, line, top: 4, bottom: 4, bevel: 4, level: 0.8 },
  );
  paintSlot(front, slot, stuff);
  if (refund) {
    mould(front, grown(refund, 2), { tones: shell, line, top: 5, bottom: 4, bevel: 2 });
    mould(front, refund, { tones: DARK, line, top: 4, bottom: 2, bevel: -4, level: 0.25 });
    paintLock(front, body.right - 13, glass.bottom + 12, stuff);
  }

  mould(front, hood, { tones: shell, line, top: 17, bottom: 5, bevel: 7, level: 0.74 });
  mould(front, grown(sign, 1), { tones: DARK, line, top: 12, bottom: 4, bevel: -2, level: 0 });
  return front;
}
