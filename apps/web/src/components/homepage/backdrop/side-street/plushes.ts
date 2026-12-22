import type { Part, Pattern, Stitch } from "../crane-games/plush";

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
const eyes = (x: number, y: number): readonly Stitch[] => [
  ...both({ at: [x, y], size: [0.13, 0.19], color: INK }),
  { at: [-x - 0.03, y - 0.05], size: [0.06, 0.06], color: "#ffffff", fine: true },
  { at: [x - 0.03, y - 0.05], size: [0.06, 0.06], color: "#ffffff", fine: true },
];

export const PLUSHES = {
  penguin: {
    parts: [
      ...pair({ at: [0.34, 0.92], size: [0.26, 0.13], dye: "orange" }),
      ...pair({ at: [0.72, 0.28], size: [0.17, 0.44], lean: -0.4, dye: "navy" }),
      { at: [0, 0.1], size: [0.76, 0.86], dye: "navy" },
      { at: [0, 0.4], size: [0.54, 0.52], dye: "white", patch: true },
      ...pair({ at: [0.24, -0.26], size: [0.32, 0.34], dye: "white", patch: true }),
      { at: [0, -0.1], size: [0.17, 0.11], dye: "orange" },
    ],
    stitches: [
      ...eyes(0.27, -0.24),
      ...both({ at: [0.42, -0.02], size: [0.16, 0.08], color: BLUSH }),
      { at: [0, 0.32], size: [0.4, 0.08], color: "#e8302a" },
    ],
  },
  seal: {
    parts: [
      ...pair({ at: [0.2, 0.9], size: [0.2, 0.12], lean: 0.4, dye: "white" }),
      ...pair({ at: [0.78, 0.5], size: [0.3, 0.17], lean: 0.6, dye: "white" }),
      { at: [0, 0.22], size: [0.88, 0.7], dye: "white" },
      { at: [0, -0.02], size: [0.7, 0.58], dye: "white", patch: true },
      ...pair({ at: [0.1, 0.16], size: [0.15, 0.12], dye: "cream" }),
    ],
    stitches: [
      ...eyes(0.34, -0.06),
      ...both({ at: [0.5, 0.14], size: [0.18, 0.09], color: BLUSH }),
      { at: [0, 0.04], size: [0.16, 0.1], color: INK },
    ],
  },
  octopus: {
    parts: [
      ...pair({ at: [0.72, 0.66], size: [0.22, 0.24], dye: "red" }),
      ...pair({ at: [0.38, 0.8], size: [0.22, 0.24], dye: "red" }),
      { at: [0, 0.84], size: [0.2, 0.22], dye: "red" },
      { at: [0, 0], size: [0.84, 0.82], dye: "red" },
      { at: [0, 0.32], size: [0.2, 0.17], dye: "rose" },
    ],
    stitches: [
      ...eyes(0.4, 0.08),
      ...both({ at: [0.6, 0.28], size: [0.18, 0.09], color: "#ff9a8c" }),
      { at: [0, 0.32], size: [0.12, 0.1], color: "#74123b" },
    ],
  },
  sheep: {
    parts: [
      ...pair({ at: [0.4, 0.86], size: [0.16, 0.16], dye: "black" }),
      ...pair({ at: [0.56, 0.42], size: [0.36, 0.36], dye: "cream" }),
      { at: [0, 0.56], size: [0.5, 0.36], dye: "cream" },
      ...pair({ at: [0.62, 0], size: [0.32, 0.34], dye: "cream" }),
      ...pair({ at: [0.36, -0.42], size: [0.36, 0.34], dye: "cream" }),
      { at: [0, -0.54], size: [0.32, 0.3], dye: "cream" },
      ...pair({ at: [0.56, -0.04], size: [0.22, 0.12], lean: 0.5, dye: "black" }),
      { at: [0, 0.06], size: [0.46, 0.44], dye: "black" },
      { at: [0, -0.3], size: [0.34, 0.2], dye: "cream" },
    ],
    stitches: [
      ...both({ at: [0.19, 0.04], size: [0.15, 0.17], color: "#ffffff" }),
      ...both({ at: [0.17, 0.05], size: [0.08, 0.1], color: INK }),
      ...both({ at: [0.3, 0.2], size: [0.13, 0.07], color: BLUSH }),
    ],
  },
} as const satisfies Readonly<Record<string, Pattern>>;
