import { expect, test } from "bun:test";
import { getTableColumns } from "drizzle-orm";
import { collection, list, listMember, order } from "@myakiba/db/schema/figure";
import { ROW_SCHEMAS } from "./snapshot";

test.each([
  ["order", order],
  ["collection", collection],
  ["list", list],
  ["listMember", listMember],
] as const)(
  "a Trash row holds every column of %s; a new column needs a field here, with a default for rows already in Trash",
  (name, table) => {
    const held: string[] = ROW_SCHEMAS[name].keyof().options;
    expect(held.toSorted()).toEqual(Object.keys(getTableColumns(table)).toSorted());
  },
);
