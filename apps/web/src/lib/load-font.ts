import extendedFile from "@/fonts/allo-extended.woff2";
import restFile from "@/fonts/allo-rest.woff2";

export async function loadFont(font: string): Promise<void> {
  try {
    await document.fonts.load(font);
  } catch {
    // The text falls back to the next face in its stack.
  }
}

/** Asked for by its letters, the browser would also wait for the text beside them. */
export async function loadMarks(): Promise<void> {
  try {
    const faces = [...document.fonts].filter(({ unicodeRange }) =>
      /^U\+2C2\b/iu.test(unicodeRange),
    );
    await Promise.all(faces.map((face) => face.load()));
  } catch {
    // The marks fall back to the next face in their stack.
  }
}

/** Each holds every letter of the core and of the files before it. */
const LARGER_FILES = [extendedFile, restFile];

let whole: { readonly at: number; readonly face: FontFace } | undefined;

async function setAllTextIn(at: number) {
  if (whole && at <= whole.at) return;
  const last = whole?.face;
  const face = new FontFace("Allo Whole", `url(${LARGER_FILES[at]})`, { weight: "400 600" });
  whole = { at, face };
  try {
    await face.load();
  } catch {
    // Each letter stays with the file that has it.
    return;
  }
  if (whole.face !== face) return;
  document.fonts.add(face);
  if (last) document.fonts.delete(last);
}

/**
 * Letters keep their distance from each other, and a bracket its height beside a capital, only inside one file.
 * So once the page has fetched a larger file for a letter the core lacks, that file sets all of the text, as
 * "Allo Whole", which the styles name before "Allo". Safari rules out the shorter ways: it goes back from an
 * added face of "Allo" to the stylesheet's when the window changes size, and it replaces the faces in
 * document.fonts, so a promise of one may never settle.
 */
export function keepWordsWhole(): void {
  new PerformanceObserver((list) => {
    const at = LARGER_FILES.findLastIndex((file) =>
      list.getEntries().some(({ name }) => name.endsWith(file)),
    );
    if (at !== -1) void setAllTextIn(at);
  }).observe({ type: "resource", buffered: true });
}
