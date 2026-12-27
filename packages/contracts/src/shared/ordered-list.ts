export const MAX_ORDERED_IDS = 20_000;

export const ORDERED_HEAD_ROWS = 50;

export const MAX_ROWS_BY_ID = 100;

export type OrderedList<Row> = {
  readonly ids: readonly string[];
  readonly head: readonly Row[];
  readonly totalCount: number;
};
