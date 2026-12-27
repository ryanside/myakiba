const ROWS_UNDER_POSTGRES_PARAMETER_LIMIT = 1000;

export async function inChunks<Row>(
  rows: readonly Row[],
  run: (chunk: Row[]) => PromiseLike<object>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += ROWS_UNDER_POSTGRES_PARAMETER_LIMIT) {
    await run(rows.slice(index, index + ROWS_UNDER_POSTGRES_PARAMETER_LIMIT));
  }
}
