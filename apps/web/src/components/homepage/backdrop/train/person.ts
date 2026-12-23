import type { Palette } from "./palette";
import { stamp } from "./pixels";
import type { Pen } from "./pixels";

/* Someone waiting with their back to us. H hair, S skin, C and D coat, P trousers, W shoes, B and G
   the bag, L its label. */
const PERSON = [
  ".....HHHH.....",
  "....HHHHHH....",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "...HHHHHHHH...",
  "..CHHHHHHHHC..",
  "..CCHHHHHHCC..",
  ".CCCHHHHHHCCC.",
  ".CCCCHHHHCCCC.",
  ".CDCCCHHCCCDC.",
  ".CDCCCCCCCCDC.",
  ".CDCCCCCCCCDC.",
  ".CDDDDDDDDDDC.",
  ".CDCCCCCCCCDG.",
  ".SCCCCCCCCCGSG",
  "..CCCCCCCCBBBB",
  "..CCCCCCCCBBBB",
  "..CCCCCCCDBBBB",
  "...PPPPPP.BLLB",
  "....PP.PP.BLLB",
  "....PP.PP.BBBB",
  "....PP.PP.GGGG",
  "....PP.PP.....",
  "....WW.WW.....",
  "....WW.WW.....",
  "...WWW.WWW....",
] as const;

/** `x` is the person's left side and `feet` the row they stand on. */
export function drawPerson(pen: Pen, palette: Palette, x: number, feet: number) {
  const colors = {
    H: palette.hair,
    S: "#f0c4a0",
    C: palette.coat,
    D: palette.coatShade,
    P: palette.trousers,
    W: palette.shoes,
    B: "#e8302a",
    G: "#b5251f",
    L: "#ffffff",
  };
  if (palette.shadow) {
    pen.fillStyle = palette.shadow;
    pen.fillRect(x + 2, feet - 1, 12, 2);
  }
  stamp(pen, PERSON, colors, x, feet - PERSON.length);
}
