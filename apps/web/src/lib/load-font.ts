export async function loadFontIfPossible(font: string): Promise<boolean> {
  try {
    await document.fonts.load(font);
    return true;
  } catch {
    return false;
  }
}

export async function loadMarksIfPossible(): Promise<boolean> {
  try {
    const faces = [...document.fonts].filter(({ unicodeRange }) =>
      /^U\+2C2\b/iu.test(unicodeRange),
    );
    await Promise.all(faces.map((face) => face.load()));
    return true;
  } catch {
    return false;
  }
}
