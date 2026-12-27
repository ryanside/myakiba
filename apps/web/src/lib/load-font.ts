export async function loadFont(font: string): Promise<void> {
  try {
    await document.fonts.load(font);
  } catch {
    // The text falls back to the next face in its stack.
  }
}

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
