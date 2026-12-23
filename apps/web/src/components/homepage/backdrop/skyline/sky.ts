import { settle } from "@/components/homepage/effect/settle";
import type { Field } from "@/components/homepage/effect/settle";
import type { Theme } from "./plate";
import type { Rgb } from "./scene";

/** The page's own colour, and the sky's where it meets the town: blue by day, purple by night. */
const SKIES = {
  light: { page: [255, 255, 255], town: [166, 211, 252] },
  dark: { page: [10, 10, 10], town: [62, 38, 112] },
} as const satisfies Record<Theme, { readonly page: Rgb; readonly town: Rgb }>;
const STOPS = 2;
/** How many dots higher the colour stands at the sides than behind the words. */
const HIGHER = 34;

type Under = {
  readonly columns: number;
  readonly ledge: number;
  readonly words: { readonly bottom: number };
};

/** The sky's colour at a dot. It fades into the page behind the words and is at its strongest where
    the app window starts. */
export function skyOver({ columns, ledge, words }: Under, theme: Theme) {
  const { page, town } = SKIES[theme];
  const top = Math.max(0, words.bottom + 3);
  const bottom = Math.max(top + 20, ledge + 6);
  const light: Field = (x, y) => {
    const side = (x / columns) * 2 - 1;
    return (y - top + HIGHER * side * side) / (bottom - top + HIGHER * 0.5);
  };
  return (x: number, y: number): Rgb => {
    const level = settle(light, x, y, STOPS);
    const tone = (c: 0 | 1 | 2) => Math.round(page[c] + (town[c] - page[c]) * level);
    return [tone(0), tone(1), tone(2)];
  };
}
