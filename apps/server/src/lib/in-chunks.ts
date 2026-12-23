/** Postgres takes 65,535 parameters a statement, and the widest rows written this way have 22 columns. */
const CHUNK_SIZE = 1000;

/** Runs one statement per chunk, for rows as many as the user's data holds. */
export async function inChunks<Row>(
  rows: readonly Row[],
  run: (chunk: Row[]) => PromiseLike<object>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += CHUNK_SIZE) {
    await run(rows.slice(index, index + CHUNK_SIZE));
  }
}
