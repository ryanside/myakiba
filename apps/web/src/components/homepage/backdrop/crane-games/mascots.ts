import type { DyeName } from "./palette";
import type { Part, Pattern, Stitch } from "./plush";

const INK = "#1a1412";
const BLUSH = "#ff8fae";

const pair = (part: Part): readonly Part[] => [
  { ...part, at: [-part.at[0], part.at[1]], lean: -(part.lean ?? 0) },
  part,
];

const both = (stitch: Stitch): readonly Stitch[] => [
  { ...stitch, at: [-stitch.at[0], stitch.at[1]] },
  stitch,
];

/** A nose and the two lines that run down from it. */
const snout = (y: number): readonly Stitch[] => [
  { at: [0, y], size: [0.2, 0.16], color: INK },
  { at: [0, y + 0.08], size: [0.07, 0.07], color: INK },
  ...both({ at: [0.085, y + 0.135], size: [0.07, 0.07], color: INK }),
];

const eyes = (x: number, y: number): readonly Stitch[] => [
  ...both({ at: [x, y], size: [0.14, 0.2], color: INK }),
  { at: [-x - 0.03, y - 0.05], size: [0.07, 0.07], color: "#ffffff", fine: true },
  { at: [x - 0.03, y - 0.05], size: [0.07, 0.07], color: "#ffffff", fine: true },
];

type Ears = "round" | "long" | "pointed" | "none";

function ears(kind: Ears, dye: DyeName, inner: DyeName, x: number, y: number): readonly Part[] {
  switch (kind) {
    case "round":
      return [
        ...pair({ at: [x * 1.12, y], size: [0.27, 0.27], dye }),
        ...pair({ at: [x * 1.12, y + 0.03], size: [0.14, 0.14], dye: inner, patch: true }),
      ];
    case "long":
      return [
        ...pair({ at: [x * 0.62, y - 0.3], size: [0.19, 0.52], lean: 0.16, dye }),
        ...pair({
          at: [x * 0.62, y - 0.28],
          size: [0.08, 0.36],
          lean: 0.16,
          dye: inner,
          patch: true,
        }),
      ];
    case "pointed":
      return [
        ...pair({ at: [x * 0.98, y], size: [0.29, 0.34], lean: 0.3, dye, pointed: true }),
        ...pair({
          at: [x * 0.96, y + 0.08],
          size: [0.15, 0.2],
          lean: 0.3,
          dye: inner,
          pointed: true,
          patch: true,
        }),
      ];
    case "none":
      return [];
  }
}

/** A sitting plush, seen from the front, with its feet out. */
function sitting(kind: Ears, dye: DyeName, pale: DyeName, inner: DyeName = pale): Pattern {
  return {
    parts: [
      ...ears(kind, dye, inner, 0.5, -0.78),
      ...pair({ at: [0.56, 0.24], size: [0.19, 0.34], lean: -0.7, dye }),
      { at: [0, 0.46], size: [0.54, 0.5], dye },
      { at: [0, 0.5], size: [0.33, 0.34], dye: pale, patch: true },
      ...pair({ at: [0.48, 0.8], size: [0.27, 0.25], dye }),
      ...pair({ at: [0.49, 0.81], size: [0.14, 0.13], dye: pale, patch: true }),
      { at: [0, -0.3], size: [0.76, 0.6], dye },
      { at: [0, -0.1], size: [0.31, 0.23], dye: pale, patch: true },
    ],
    stitches: [
      ...eyes(0.38, -0.28),
      ...both({ at: [0.55, -0.08], size: [0.18, 0.08], color: BLUSH }),
      { at: [0, -0.17], size: [0.17, 0.1], color: INK },
    ],
  };
}

/** A round plush that is all head, the kind that is stacked in a wall. */
function bun(kind: Ears, dye: DyeName, pale: DyeName, inner: DyeName = pale): Pattern {
  return {
    parts: [
      ...ears(kind, dye, inner, 0.55, -0.66),
      ...pair({ at: [0.46, 0.74], size: [0.24, 0.15], dye: pale }),
      { at: [0, 0.06], size: [1, 0.76], dye },
      ...pair({ at: [0.4, 0.3], size: [0.46, 0.36], dye: pale, patch: true }),
      { at: [0, 0.2], size: [0.3, 0.3], dye: pale, patch: true },
      ...(kind === "pointed"
        ? pair({ at: [0.3, -0.33], size: [0.11, 0.08], dye: pale, patch: true })
        : []),
    ],
    stitches: [
      ...eyes(0.42, -0.02),
      ...both({ at: [0.68, 0.2], size: [0.2, 0.1], color: BLUSH }),
      ...snout(0.1),
    ],
  };
}

const chick: Pattern = {
  parts: [
    { at: [0, -0.78], size: [0.12, 0.2], lean: 0.3, dye: "yellow" },
    ...pair({ at: [0.3, 0.82], size: [0.22, 0.12], dye: "orange" }),
    { at: [0, 0.04], size: [0.9, 0.82], dye: "yellow" },
    ...pair({ at: [0.8, 0.2], size: [0.2, 0.34], lean: -0.35, dye: "yellow" }),
    { at: [0, 0.06], size: [0.2, 0.13], dye: "orange" },
  ],
  stitches: [
    ...eyes(0.4, -0.12),
    ...both({ at: [0.58, 0.08], size: [0.2, 0.1], color: "#ff9a6b" }),
  ],
};

const frog: Pattern = {
  parts: [
    ...pair({ at: [0.44, -0.62], size: [0.28, 0.28], dye: "green" }),
    ...pair({ at: [0.44, -0.64], size: [0.17, 0.17], dye: "white", patch: true }),
    ...pair({ at: [0.62, 0.72], size: [0.26, 0.15], dye: "green" }),
    { at: [0, 0.08], size: [0.94, 0.72], dye: "green" },
    { at: [0, 0.42], size: [0.6, 0.36], dye: "cream", patch: true },
  ],
  stitches: [
    ...eyes(0.44, -0.62),
    ...both({ at: [0.66, 0.12], size: [0.2, 0.1], color: BLUSH }),
    { at: [0, 0.14], size: [0.5, 0.07], color: "#235010" },
  ],
};

/** A shark lies on its belly and looks to the left. */
const shark: Pattern = {
  parts: [
    { at: [1.16, -0.2], size: [0.13, 0.36], lean: 0.5, dye: "blue" },
    { at: [1.14, 0.22], size: [0.12, 0.26], lean: -0.7, dye: "blue" },
    { at: [0.12, -0.46], size: [0.22, 0.28], lean: 0.45, dye: "blue", pointed: true },
    { at: [0, 0], size: [1.16, 0.47], dye: "blue" },
    { at: [-0.22, 0.2], size: [0.86, 0.26], dye: "white", patch: true },
    { at: [-0.06, 0.34], size: [0.17, 0.3], lean: -0.7, dye: "blue" },
  ],
  stitches: [
    { at: [-0.72, -0.12], size: [0.1, 0.13], color: INK },
    { at: [-0.82, 0.12], size: [0.36, 0.07], color: "#e0607a" },
    { at: [-0.36, -0.02], size: [0.05, 0.2], color: "#2a80cc" },
    { at: [-0.24, -0.02], size: [0.05, 0.2], color: "#2a80cc" },
  ],
};

export const MASCOTS = {
  shiba: bun("pointed", "orange", "cream"),
  cat: bun("pointed", "white", "white", "pink"),
  bunny: sitting("long", "pink", "white"),
  bear: sitting("round", "brown", "cream"),
  rosebear: sitting("round", "rose", "cream", "pink"),
  mintbear: sitting("round", "mint", "white"),
  lilacbunny: sitting("long", "lilac", "white", "pink"),
  bluecat: sitting("pointed", "blue", "white", "pink"),
  chick,
  frog,
  shark,
} as const satisfies Readonly<Record<string, Pattern>>;

export type Mascot = keyof typeof MASCOTS;
