import extendedFile from "@/fonts/allo-extended.woff2";
import restFile from "@/fonts/allo-rest.woff2";

export async function loadFont(font: string, letters?: string): Promise<void> {
  try {
    await document.fonts.load(font, letters);
  } catch {
    // The text falls back to the next face in its stack.
  }
}

/** In the order of fonts.css, after the core. Each holds every letter of the files before it. */
const LARGER_FILES = [extendedFile, restFile];

/** Changes after `document.fonts.ready`, so code that measures text must measure it again. */
export const wholeFont = new EventTarget();

/** Each file once, though every face that starts to load asks for it again. */
const asked = new Set<number>();

let whole: { readonly at: number; readonly face: FontFace } | undefined;

async function setAllTextIn(at: number, loaded?: Promise<unknown>) {
  try {
    await loaded;
    if (asked.has(at) || (whole && at < whole.at)) return;
    asked.add(at);
    const face = await new FontFace("Allo Whole", `url(${LARGER_FILES[at]})`, {
      weight: "400 600",
    }).load();
    if (whole && at < whole.at) return;
    document.fonts.add(face);
    if (whole) document.fonts.delete(whole.face);
    whole = { at, face };
    wholeFont.dispatchEvent(new Event("change"));
  } catch {
    // Each letter stays with the file that has it.
  }
}

function followFaces() {
  const allo = [...document.fonts].filter(({ family }) => family.replaceAll('"', "") === "Allo");
  const core = allo.findIndex(({ unicodeRange }) => /^U\+20-/iu.test(unicodeRange));
  if (core === -1) return;
  for (const at of LARGER_FILES.keys()) {
    const face = allo[core + 1 + at];
    if (face) void setAllTextIn(at, face.loaded);
  }
}

/**
 * Letters keep their distance from each other, and a bracket its height beside a capital, only inside one file.
 * So once the page has a larger file for a letter the core lacks, that file sets all of the text, as "Allo
 * Whole", which the styles name before "Allo". It cannot be one more face of "Allo", because Safari goes back
 * to the stylesheet's faces when the window changes size.
 *
 * Two signals say that the page has the file. The faces come with a stylesheet, which the homepage gets only
 * later, so each one that arrives has its faces followed. Chrome replaces the faces when a stylesheet goes, and
 * then only the download tells. That is not enough alone, because Firefox and Safari record no request for a
 * font they take from their cache.
 */
export function keepWordsWhole(): void {
  const followNewFaces = ({ target }: Event) => {
    if (target instanceof HTMLLinkElement) followFaces();
  };
  document.addEventListener("load", followNewFaces, { capture: true });
  followFaces();
  new PerformanceObserver((list) => {
    for (const { name } of list.getEntries()) {
      const at = LARGER_FILES.findIndex((file) => name.endsWith(file));
      if (at !== -1) void setAllTextIn(at);
    }
  }).observe({ type: "resource", buffered: true });
}
