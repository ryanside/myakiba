import { replaceEqualDeep } from "@tanstack/react-query";

const sameValue = <Value>(a: Value, b: Value) => replaceEqualDeep(a, b) === a;

/** The fields of a form that hold something else than when it opened. */
export function changedFields<Values extends object>(
  opening: Values,
  edited: Values,
): Partial<Values> {
  const fields = Object.keys(edited) as (keyof Values)[];
  const changed = fields.filter((field) => !sameValue(opening[field], edited[field]));
  return Object.fromEntries(changed.map((field) => [field, edited[field]])) as Partial<Values>;
}

/** Puts back each field in `before` that still shows the failed edit. One written since keeps its value. */
export function withoutEdit<Row extends object>(
  row: Row,
  edit: Partial<Row>,
  before: Partial<Row>,
): Row {
  const fields = Object.keys(before) as (keyof Row)[];
  const shown = fields.filter((field) => sameValue(row[field], edit[field]));
  return { ...row, ...Object.fromEntries(shown.map((field) => [field, before[field]])) };
}
