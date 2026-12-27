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

export const rowIdsQuerySchema = z.object({
  ids: commaSeparatedStringArraySchema.pipe(
    z.array(z.string().max(WRITE_LIMITS.id)).min(1).max(MAX_ROWS_BY_ID),
  ),
});

export const EVERY_MATCH = { limit: MAX_ORDERED_IDS, offset: 0 } as const;

export const HEAD = { count: ORDERED_HEAD_ROWS, fields: ["head"] } as const;

export const utcInstant = (column: AnyPgColumn) =>
  sql<string>`to_char(${column}, 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

type NeedsDrizzleDecoder = {
  readonly _:
    | { readonly data: Date }
    | { readonly type: Date }
    | { readonly columnType: "PgNumeric" };
};

type ReadsTheSameAsJson<TField> = TField extends NeedsDrizzleDecoder
  ? { readonly fix: "json_build_object skips Drizzle's decoder, so convert the column in SQL" }
  : TField;

export const jsonRow = <TFields extends Record<string, AnyColumn | SQL>>(
  id: AnyPgColumn,
  fields: TFields & { readonly [K in keyof TFields]: ReadsTheSameAsJson<TFields[K]> },
) => ({
  id: sql<string>`${id}`,
  head: sql<SelectResultFields<TFields>>`json_build_object(${sql.join(
    Object.entries(fields).map(([name, field]) => sql`${sql.raw(`'${name}'`)}, ${field}`),
    sql`, `,
  )})`,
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

export function inIdOrder<Row>(ids: readonly string[], found: readonly JsonRow<Row>[]): Row[] {
  const byId = new Map(found.map(({ id, head }) => [id, head] as const));
  return ids.flatMap((id) => byId.get(id) ?? []);
}
