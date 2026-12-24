import { replaceEqualDeep } from "@tanstack/react-query";

export const sameValue = <Value>(a: Value, b: Value) => replaceEqualDeep(a, b) === a;

export function changedFields<Values extends object>(
  opening: Values,
  edited: Values,
): Partial<Values> {
  const fields = Object.keys(edited) as (keyof Values)[];
  const changed = fields.filter((field) => !sameValue(opening[field], edited[field]));
  return Object.fromEntries(changed.map((field) => [field, edited[field]])) as Partial<Values>;
}
