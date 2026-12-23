import { sql } from "drizzle-orm";
import type { AnyColumn, SQL } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import type { SelectResultFields } from "drizzle-orm/query-builders/select.types";
import * as z from "zod";
import { commaSeparatedStringArraySchema } from "@myakiba/contracts/search/query-params";
import {
  MAX_ORDERED_IDS,
  MAX_ROWS_BY_ID,
  ORDERED_HEAD_ROWS,
} from "@myakiba/contracts/shared/ordered-list";
import { WRITE_LIMITS } from "@myakiba/contracts/shared/write-limits";

/** The ids one request for rows names. */
export const rowIdsQuerySchema = z.object({
  ids: commaSeparatedStringArraySchema.pipe(
    z.array(z.string().max(WRITE_LIMITS.id)).min(1).max(MAX_ROWS_BY_ID),
  ),
});

/** The window of an ordered list's one id read, for `paginate`. */
export const EVERY_MATCH = { limit: MAX_ORDERED_IDS, offset: 0 } as const;

/** Only the first matches carry their whole row, in the field `head`. */
export const HEAD = { count: ORDERED_HEAD_ROWS, fields: ["head"] } as const;

/** A timestamp as the API sends it. */
export const utcInstant = (column: AnyPgColumn) =>
  sql<string>`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

/**
 * A row as one JSON value beside its id, so the id read can carry its first rows. The fields must
 * read as the API sends them, because this skips their decoders.
 */
export const jsonRow = <TFields extends Record<string, AnyColumn | SQL>>(
  id: AnyPgColumn,
  fields: TFields,
) => ({
  id: sql<string>`${id}`,
  head: sql<SelectResultFields<TFields> | null>`json_build_object(${sql.join(
    Object.entries(fields).map(([name, field]) => sql`${sql.raw(`'${name}'`)}, ${field}`),
    sql`, `,
  )})`,
});

/** The same row without its data. Sorting and totalling every match with its data costs twice as much. */
export const idAlone = <Row>({
  id,
}: {
  readonly id: SQL<string>;
  readonly head: SQL<Row | null>;
}) => ({
  id,
  head: sql<Row | null>`NULL`,
});

type JsonRow<Row> = { readonly id: string; readonly head: Row | null };

export const rowsOf = <Row>(found: readonly JsonRow<Row>[]): Row[] =>
  found.flatMap(({ head }) => head ?? []);

export function asOrderedList<Row, TPage>({
  items,
  ...totals
}: TPage & { readonly items: readonly JsonRow<Row>[] }) {
  return { ids: items.map(({ id }) => id), head: rowsOf(items), ...totals };
}

/** Adds the first rows to a page of ids, read by `rows` in the same snapshot. */
export async function withFirstRows<Row, TPage>(
  { items, ...totals }: TPage & { readonly items: readonly { readonly id: string }[] },
  rows: (ids: readonly string[]) => PromiseLike<readonly JsonRow<Row>[]>,
) {
  const ids = items.map(({ id }) => id);
  const first = ids.slice(0, ORDERED_HEAD_ROWS);
  const head = first.length === 0 ? [] : inIdOrder(first, await rows(first));
  return { ids, head, ...totals };
}

/** The rows found for these ids, in the ids' order. An id with no row is left out. */
export function inIdOrder<Row>(ids: readonly string[], found: readonly JsonRow<Row>[]): Row[] {
  const byId = new Map(found.map(({ id, head }) => [id, head] as const));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
