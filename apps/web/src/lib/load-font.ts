/** Loads the files of a font that hold these letters. */
export async function loadLetters(font: string, letters?: string): Promise<void> {
  try {
    await document.fonts.load(font, letters);
  } catch {
    // The text falls back to the next face in its stack.
  }
}

export const loadFont = (font: string) => loadLetters(font);
