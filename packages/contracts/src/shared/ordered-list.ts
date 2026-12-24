/** A list that loads as you scroll answers the id of every match in order, up to this many. */
export const MAX_ORDERED_IDS = 20_000;

/** The first rows come with the ids, so the page's first screen needs one request. */
export const ORDERED_HEAD_ROWS = 50;

/** The most rows one request loads by id. */
export const MAX_ROWS_BY_ID = 100;

/** The id of every match in order, the first of their rows, and how many match. */
export type OrderedList<Row> = {
  readonly ids: readonly string[];
  readonly head: readonly Row[];
  readonly totalCount: number;
};
