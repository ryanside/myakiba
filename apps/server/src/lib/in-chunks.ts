const CHUNK_SIZE = 1000;

export async function inChunks<Row>(
  rows: readonly Row[],
  run: (chunk: Row[]) => PromiseLike<object>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += CHUNK_SIZE) {
    await run(rows.slice(index, index + CHUNK_SIZE));
  }
}
