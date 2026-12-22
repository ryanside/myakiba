import type { Pen } from "../train/pixels";

/* Letters three wide and five high, row after row. */
const LETTERS = new Map([
  ["0", "### #.# #.# #.# ###"],
  ["1", ".#. ##. .#. .#. ###"],
  ["2", "##. ..# .#. #.. ###"],
  ["3", "##. ..# .#. ..# ##."],
  ["4", "#.# #.# ### ..# ..#"],
  ["5", "### #.. ##. ..# ##."],
  ["6", ".## #.. ### #.# ###"],
  ["7", "### ..# .#. .#. .#."],
  ["8", "### #.# ### #.# ###"],
  ["9", "### #.# ### ..# ##."],
  ["A", ".#. #.# ### #.# #.#"],
  ["E", "### #.. ##. #.. ###"],
  ["I", "### .#. .#. .#. ###"],
  ["K", "#.# #.# ##. #.# #.#"],
  ["M", "#.# ### ### #.# #.#"],
  ["N", "##. #.# #.# #.# #.#"],
  ["O", "### #.# #.# #.# ###"],
  ["R", "##. #.# ##. #.# #.#"],
  ["U", "#.# #.# #.# #.# ###"],
  ["Y", "#.# #.# .#. .#. .#."],
]);

export function write(pen: Pen, color: string, text: string, x: number, y: number) {
  pen.fillStyle = color;
  for (let at = 0; at < text.length; at++) {
    const letter = LETTERS.get(text.charAt(at));
    if (letter === undefined) continue;
    for (let dot = 0; dot < letter.length; dot++) {
      if (letter.charAt(dot) !== "#") continue;
      pen.fillRect(x + at * 4 + (dot % 4), y + Math.floor(dot / 4), 1, 1);
    }
  }
}
