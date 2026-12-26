import path from "node:path";
import { expect, test } from "bun:test";
import { Glob } from "bun";
import { is } from "drizzle-orm";
import { PgTable, getTableConfig } from "drizzle-orm/pg-core";

const SCHEMA = path.join(import.meta.dir, "schema");

test("no table declares a primary key over several columns", async () => {
  const modules = await Promise.all(
    [...new Glob("**/*.ts").scanSync(SCHEMA)].map((file) => import(path.join(SCHEMA, file))),
  );
  const tables = modules
    .flatMap((exported) => Object.values<unknown>(exported))
    .filter((value) => is(value, PgTable))
    .map(getTableConfig);

  expect(tables.map(({ name }) => name)).toContain("add_commit");
  expect(
    tables.filter(({ primaryKeys }) => primaryKeys.length > 0).map(({ name }) => name),
  ).toEqual([]);
});
