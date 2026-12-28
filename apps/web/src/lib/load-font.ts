export async function loadFontIfPossible(font: string, letters?: string): Promise<boolean> {
  try {
    await document.fonts.load(font, letters);
    return true;
  } catch {
    return false;
  }
}
