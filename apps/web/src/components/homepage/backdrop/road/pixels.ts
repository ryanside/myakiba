export type Pixels = Uint8ClampedArray;

/** A picture's pixels as numbers: red, green, blue and alpha, row by row. */
export async function readPixels(src: string, columns: number, rows: number): Promise<Pixels> {
  const image = new Image();
  image.src = src;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = columns;
  canvas.height = rows;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return new Uint8ClampedArray(columns * rows * 4);
  context.drawImage(image, 0, 0, columns, rows);
  return context.getImageData(0, 0, columns, rows).data;
}
