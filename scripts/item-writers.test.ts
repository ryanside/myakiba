import { describe, expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";

const TABLES = ["item", "item_release", "entry", "entry_to_item"] as const;
const WRITER = "apps/server/src/lib/item-database.ts";

const OWNERSHIP_MIGRATION_FILES = new Set([
  "packages/db/src/item-ownership/migrate.ts",
  "packages/db/src/item-ownership/seed.ts",
]);

const ALLOWED_WRITES: ReadonlyMap<string, Write> = new Map([
  // Drizzle takes the whole schema.
  ["packages/db/src/client.ts", { verb: "import", table: "*" }],
  ["packages/db/src/release-precision/migrate.ts", { verb: "update", table: "item_release" }],
]);

type Write = { readonly verb: string; readonly table: string };

function strayWrites<T extends Write>(file: string, found: readonly T[]): readonly T[] {
  if (file === WRITER) return found.filter(({ verb }) => verb === "re-export");
  const allowed = ALLOWED_WRITES.get(file);
  const [only] = found;
  const isAllowed =
    allowed !== undefined &&
    found.length === 1 &&
    only?.verb === allowed.verb &&
    only.table === allowed.table;
  return isAllowed ? [] : found;
}

const SCHEMA = /(?:^|\/)schema\/figure(?:\.[cm]?[jt]s)?$/u;
const DRIZZLE_WRITES = new Set(["insert", "update", "delete"]);
const TABLE = `"?(?:public"?\\."?)?(${TABLES.join("|")})"?`;
// PostgreSQL's relation_expr: `t`, `t *`, `ONLY t` or `ONLY (t)`.
const RELATION = `(?:only\\s*\\(\\s*${TABLE}\\s*\\)|(?:only\\s+)?${TABLE}(?:\\s*\\*)?)`;
const ALIAS = `(?:\\s+(?:as\\s+)?(?:"(?:[^"]|"")+"|\\w+))?`;
// An alias with nothing after it must follow AS or be quoted: "delete from item list" is prose.
const STATED_ALIAS = `(?:\\s+as\\s+(?:"(?:[^"]|"")+"|\\w+)|\\s+"(?:[^"]|"")+")?`;
const RAW_WRITES = [
  new RegExp(
    `\\b(insert)\\s+into\\s+${TABLE}(?:\\s+as\\s+(?:"(?:[^"]|"")+"|\\w+))?\\s*(?:\\(|\\b(?:values|select|default|table|with|overriding)\\b)`,
    "giu",
  ),
  new RegExp(`\\b(update)\\s+${RELATION}(?:${ALIAS}\\s+|(?<=\\*)\\s*)set\\b`, "giu"),
  new RegExp(
    `\\b(delete)\\s+from\\s+${RELATION}(?:${STATED_ALIAS}\\s*(?:;|\\)|$)|${ALIAS}\\s+(?:where|using|returning)\\b)`,
    "giu",
  ),
  new RegExp(`\\b(merge)\\s+into\\s+(?:only\\s+)?${TABLE}(?=[\\s(;]|$)`, "giu"),
  new RegExp(`\\b(copy)\\s+${TABLE}(?:\\s*\\([^)]*\\))?\\s+from\\b`, "giu"),
];
const NAME = `(?:only\\s+)?(?:"(?:[^"]|"")+"|[a-z_][\\w$]*)(?:\\.(?:"(?:[^"]|"")+"|[a-z_][\\w$]*))?\\*?`;
// A cascade empties every table that references the ones named, so it can reach the Item tables.
const TRUNCATE = new RegExp(
  `\\btruncate\\s+(?:table\\s+)?(${NAME}(?:\\s*,\\s*${NAME})*)(\\s+(?:(?:restart|continue)\\s+identity\\s+)?cascade\\b)?`,
  "giu",
);
const SQL_VERB_BEFORE =
  /\b(insert\s+into|update|delete\s+from|merge\s+into|truncate(?:\s+table)?)\s+(?:only\s+)?$/iu;
const SQL_COMMENT = /\/\*[\s\S]*?\*\/|--[^\n]*/gu;
const PRODUCTION = /^(?:apps|packages)\/.+\.[cm]?[jt]sx?$/u;
const NOT_PRODUCTION = /\.(?:type-)?test\.[cm]?[jt]sx?$|\.d\.[cm]?ts$|(?:^|\/)(?:test|e2e)\//u;

const isProduction = (file: string) => PRODUCTION.test(file) && !NOT_PRODUCTION.test(file);
const isTable = (name: string) => (TABLES as readonly string[]).includes(name);

type ItemWrite = { readonly line: number; readonly verb: string; readonly table: string };

function truncated(names: string): string[] {
  return names
    .split(",")
    .map((name) =>
      name
        .trim()
        .replace(/^only\s+/iu, "")
        .replace(/\*$/u, "")
        .replaceAll('"', "")
        .replace(/^public\./iu, "")
        .toLowerCase(),
    )
    .filter(isTable);
}

function unwrapped(node: Node): Node {
  switch (node.type) {
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
    case "TSTypeAssertion":
    case "ParenthesizedExpression":
      return unwrapped(node.expression);
    default:
      return node;
  }
}

/** The values an expression can take: either branch, either side, or a sequence's last. */
function operands(node: Node): Node[] {
  switch (node.type) {
    case "ConditionalExpression":
      return [node.consequent, node.alternate];
    case "LogicalExpression":
      return [node.left, node.right];
    case "SequenceExpression":
      return node.expressions.slice(-1);
    default:
      return [];
  }
}

const nameOf = (node: Node): string | undefined => {
  if (node.type === "Identifier") return node.name;
  if (node.type === "Literal") return String(node.value);
  if (node.type === "TemplateLiteral" && node.expressions.length === 0)
    return node.quasis[0]?.value.cooked ?? undefined;
  return undefined;
};

/** The property a member expression reads: `a.b`, `a["b"]` or ``a[`b`]``. */
const keyOf = (node: Node): string | undefined => {
  if (node.type !== "MemberExpression") return undefined;
  if (!node.computed) return node.property.type === "Identifier" ? node.property.name : undefined;
  return nameOf(node.property);
};

function itemWrites(file: string, text: string): ItemWrite[] {
  const writes: ItemWrite[] = [];
  const write = (offset: number, verb: string, table: string) =>
    writes.push({ line: text.slice(0, offset).split("\n").length, verb, table });
  const tables = new Map<string, string>();
  const namespaces = new Set<string>();
  const sqlText = (value: string, start: number) => {
    const code = value.replaceAll(SQL_COMMENT, " ");
    for (const pattern of RAW_WRITES) {
      for (const [, verb = "", ...named] of code.matchAll(pattern)) {
        write(start, verb.toLowerCase(), (named.find(Boolean) ?? "").toLowerCase());
      }
    }
    for (const [, names = "", cascade] of code.matchAll(TRUNCATE)) {
      for (const table of truncated(names)) write(start, "truncate", table);
      if (cascade) write(start, "truncate", "cascade");
    }
  };
  const tableOf = (value: Node): string | undefined => {
    const node = unwrapped(value);
    const operand = operands(node).map(tableOf).find(Boolean);
    if (operand) return operand;
    if (node.type === "Identifier") return tables.get(node.name);
    if (node.type !== "MemberExpression" || node.object.type !== "Identifier") return undefined;
    const key = namespaces.has(node.object.name) ? keyOf(node) : undefined;
    return key && isTable(key) ? key : undefined;
  };
  const held = (value: Node): string[] => {
    const node = unwrapped(value);
    if (node.type === "ObjectExpression")
      return node.properties.flatMap((property) =>
        property.type === "Property" ? held(property.value) : [],
      );
    if (node.type === "ArrayExpression")
      return node.elements.flatMap((element) =>
        element && element.type !== "SpreadElement" ? held(element) : [],
      );
    const table = tableOf(node);
    return table ? [table] : [];
  };
  const copied = (offset: number, value: Node | null | undefined) => {
    for (const table of value ? held(value) : []) write(offset, "copy", table);
  };
  const reExported = (offset: number, local: string | undefined) => {
    if (local === undefined) return;
    const table = tables.get(local);
    if (table) write(offset, "re-export", table);
  };
  const visitor = new Visitor({
    ImportDeclaration(node) {
      if (!SCHEMA.test(node.source.value)) return;
      for (const specifier of node.specifiers) {
        if (specifier.type === "ImportNamespaceSpecifier") {
          namespaces.add(specifier.local.name);
          write(node.start, "import", "*");
        }
        if (specifier.type !== "ImportSpecifier") continue;
        const imported = nameOf(specifier.imported);
        if (imported && isTable(imported)) tables.set(specifier.local.name, imported);
      }
    },
    ExportNamedDeclaration(node) {
      for (const specifier of node.specifiers) {
        const local = nameOf(specifier.local);
        if (node.source === null) reExported(specifier.start, local);
        else if (SCHEMA.test(node.source.value) && local && isTable(local))
          write(specifier.start, "re-export", local);
      }
    },
    ExportAllDeclaration(node) {
      if (SCHEMA.test(node.source.value)) write(node.start, "re-export", "*");
    },
    ExportDefaultDeclaration(node) {
      const table = tableOf(node.declaration);
      if (table) write(node.start, "re-export", table);
    },
    VariableDeclarator(node) {
      copied(node.start, node.init);
    },
    AssignmentExpression(node) {
      copied(node.start, node.right);
    },
    ImportExpression(node) {
      if (SCHEMA.test(nameOf(node.source) ?? "")) write(node.start, "import", "*");
    },
    AssignmentPattern(node) {
      copied(node.start, node.right);
    },
    ForOfStatement(node) {
      copied(node.start, node.right);
    },
    PropertyDefinition(node) {
      copied(node.start, node.value);
    },
    ReturnStatement(node) {
      copied(node.start, node.argument);
    },
    ArrowFunctionExpression(node) {
      if (node.expression) copied(node.start, node.body);
    },
    CallExpression(node) {
      const callee = unwrapped(node.callee);
      const [first] = node.arguments;
      const verb = keyOf(callee);
      if (!verb || !DRIZZLE_WRITES.has(verb) || !first) return;
      const table = tableOf(first);
      if (table) write(node.start, verb, table);
    },
    Literal(node) {
      sqlText(String(node.value), node.start);
    },
    TemplateLiteral(node) {
      sqlText(
        node.quasis.map((quasi) => quasi.value.cooked ?? quasi.value.raw).join(" ? "),
        node.start,
      );
      for (const [index, expression] of node.expressions.entries()) {
        const table = tableOf(expression);
        const before = node.quasis[index]?.value.raw.replaceAll(SQL_COMMENT, " ");
        const verb = before?.match(SQL_VERB_BEFORE)?.[1]?.split(/\s/u)[0];
        if (table && verb) write(expression.start, verb.toLowerCase(), table);
      }
    },
  });
  // The first walk learns the imported names. The second reports, so a write above the import is found.
  const { program } = parseSync(file, text);
  visitor.visit(program);
  writes.length = 0;
  visitor.visit(program);
  return writes;
}

describe("an Item table write", () => {
  const writes = (body: string) => itemWrites("fixture.tsx", body);

  test.each([
    [`import { item } from "@myakiba/db/schema/figure"; tx.insert(item).values({});`],
    [`import { entry as e } from "@myakiba/db/schema/figure"; tx.update(e).set({});`],
    [`import * as figure from "@myakiba/db/schema/figure"; drizzle({ client, schema: figure });`],
    ["await tx.execute(sql`INSERT INTO item (id) VALUES (1)`);"],
    ['await tx.unsafe("insert into public.entry_to_item(item_id) values ($1)");'],
    ["await sql`UPDATE item i SET title = 'x' WHERE i.id = 1`;"],
    ['await sql.unsafe(`update "entry" set name = $1`);'],
    ["await sql`DELETE FROM item_release WHERE item_id = 1`;"],
    [
      `import { item } from "@myakiba/db/schema/figure"; await tx.execute(sql\`delete from \${item} where id = 1\`);`,
    ],
    [`export { item } from "@myakiba/db/schema/figure";`],
    [`export * from "@myakiba/db/schema/figure";`],
    [`import { item_release } from "@myakiba/db/schema/figure"; export { item_release };`],
    [`import { item } from "@myakiba/db/schema/figure"; export default item;`],
    [`import { item } from "@myakiba/db/schema/figure"; const t = item;`],
    [`import { item } from "@myakiba/db/schema/figure"; let t; t = item;`],
    [`import { item } from "@myakiba/db/schema/figure"; const tables = { target: item };`],
    [`import { entry } from "@myakiba/db/schema/figure"; const tables = [{ people: [entry] }];`],
    [`const figure = await import("@myakiba/db/schema/figure"); tx.delete(figure.item_release);`],
    ["await sql`TRUNCATE item`;"],
    ['await sql.unsafe("truncate table only collection, public.entry restart identity");'],
    ['await sql.unsafe(`TRUNCATE "user" CASCADE`);'],
    ["await sql`MERGE INTO item i USING src s ON i.id = s.id WHEN MATCHED THEN DELETE`;"],
    ["await sql`DELETE FROM -- every row\n item WHERE true`;"],
    ["await sql`UPDATE /* x */ entry SET name = 'y'`;"],
    [
      `import { item } from "@myakiba/db/schema/figure"; await tx.execute(sql\`insert /* x */ into \${item} (id) values (1)\`);`,
    ],
    [
      `import { item } from "@myakiba/db/schema/figure"; tx.insert(item as typeof item).values({});`,
    ],
    [`import { item } from "@myakiba/db/schema/figure"; tx.insert(item!).values({});`],
    [`import { item } from "@myakiba/db/schema/figure"; tx.insert((item)).values({});`],
    [
      `import { entry } from "@myakiba/db/schema/figure"; tx.update(entry satisfies object).set({});`,
    ],
    [`import { item } from "@myakiba/db/schema/figure"; tx["insert"](item).values({});`],
    [`import { item } from "@myakiba/db/schema/figure"; tx[\`delete\`](item);`],
    ["await sql`COPY item FROM STDIN`;"],
    [
      'await sql.unsafe("copy public.entry_to_item (entry_id, item_id) from stdin with (format csv)");',
    ],
    [
      `import { item } from "@myakiba/db/schema/figure"; function write(t = item) { tx.insert(t); }`,
    ],
    [`import { item } from "@myakiba/db/schema/figure"; for (const t of [item]) tx.insert(t);`],
    [`import { entry } from "@myakiba/db/schema/figure"; class Writer { table = entry; }`],
    [`import("@myakiba/db/schema/figure").then((m) => m.item_release);`],
    [`import { item } from "@myakiba/db/schema/figure"; const table = () => item;`],
    ['await sql`UPDATE item AS "target" SET title = 1 WHERE "target".id = 2`;'],
    ['await sql`UPDATE entry "e" SET name = 1`;'],
    ["await sql`UPDATE item * SET title = 1`;"],
    ["await sql`DELETE FROM item*`;"],
    ['await sql`DELETE FROM entry AS "e" WHERE "e".id = 1`;'],
    ['await sql`INSERT INTO item AS "i" (id) VALUES (1)`;'],
    [`import { item } from "@myakiba/db/schema/figure"; tx.insert((0, item));`],
    [
      `import { item, collection } from "@myakiba/db/schema/figure"; tx.insert(flag ? item : collection);`,
    ],
    [`import { entry } from "@myakiba/db/schema/figure"; tx.delete(table ?? entry);`],
    ["await sql`DELETE FROM item AS i`;"],
    ["await sql`WITH gone AS (DELETE FROM item) SELECT 1`;"],
    ["await sql`INSERT INTO item TABLE backup`;"],
    ["await sql`INSERT INTO item WITH q AS (SELECT 1) SELECT * FROM q`;"],
    ["await sql`INSERT INTO item OVERRIDING USER VALUE VALUES (1)`;"],
    ["await sql`UPDATE item*SET title = 1`;"],
    ['await sql`INSERT INTO item AS "tar""get" (id) VALUES (1)`;'],
    ['await sql`DELETE FROM item AS "tar""get" WHERE id = 1`;'],
  ])("is found in %s", (body) => {
    expect(writes(body)).toHaveLength(1);
  });

  test.each([
    ['await sql`UPDATE item AS "target" SET title = 1`;', "update", "item"],
    ["await sql`UPDATE ONLY (item_release) SET date = now()`;", "update", "item_release"],
    ["await sql`DELETE FROM entry * WHERE id = 1`;", "delete", "entry"],
    ["await sql`DELETE FROM ONLY ( entry_to_item ) WHERE true`;", "delete", "entry_to_item"],
  ])("names the table %s writes", (body, verb, table) => {
    expect(writes(body)).toEqual([{ line: 1, verb, table }]);
  });

  test.each([
    [`import { item } from "@myakiba/db/schema/figure"; tx.select().from(item);`],
    [`import { collection } from "@myakiba/db/schema/figure"; tx.update(collection).set({});`],
    [`const item = 1; seen.delete(item);`],
    ["await sql`UPDATE collection c SET item_id = 1`;"],
    ["await sql`DELETE FROM collection * WHERE item_id = 1`;"],
    ["await sql`INSERT INTO item_releases_archive (id) VALUES (1)`;"],
    [`toast("Failed to update item. Please try again.");`],
    [`const text = "Delete from item list";`],
    [`import { item } from "@myakiba/db/schema/figure"; const id = item.id;`],
    [
      `import { item } from "@myakiba/db/schema/figure"; tx.select().from(item).for("update", { of: item });`,
    ],
    [`export { collection } from "@myakiba/db/schema/figure";`],
    ["await sql`TRUNCATE collection`;"],
    ["await sql`COPY item TO STDOUT`;"],
  ])("is not found in %s", (body) => {
    expect(writes(body)).toEqual([]);
  });
});

describe("a one-time db-push step's allowance", () => {
  const MIGRATION = "packages/db/src/release-precision/migrate.ts";
  const update = { line: 1, verb: "update", table: "item_release" };

  test("lets the release precision step make its one update of item_release", async () => {
    const source = await Bun.file(path.resolve(import.meta.dir, "..", MIGRATION)).text();
    const found = itemWrites(MIGRATION, source).map(({ verb, table }) => ({ verb, table }));
    expect(found).toEqual([{ verb: "update", table: "item_release" }]);
    expect(strayWrites(MIGRATION, [update])).toEqual([]);
  });

  test.each([
    ["another file beside it", "packages/db/src/release-precision/backfill.ts", [update]],
    ["a write to another Item table", MIGRATION, [{ ...update, table: "item" }]],
    ["an insert into item_release", MIGRATION, [{ ...update, verb: "insert" }]],
    ["a second update", MIGRATION, [update, { ...update, line: 2 }]],
  ])("does not reach %s", (_case, file, found) => {
    expect(strayWrites(file, found)).toEqual(found);
  });
});

const CLIENT = "packages/db/src/client.ts";

test("the client may hand the schema module to Drizzle and write no Item table with it", () => {
  const opens = `import * as figure from "./schema/figure"; drizzle({ client, schema: { ...figure } });`;
  expect(strayWrites(CLIENT, itemWrites(CLIENT, opens))).toEqual([]);
  expect(strayWrites("packages/db/src/other.ts", itemWrites("other.ts", opens))).toHaveLength(1);
  const deletes = itemWrites(CLIENT, `${opens} tx.delete(figure.entry);`);
  expect(strayWrites(CLIENT, deletes)).toContainEqual({ line: 1, verb: "delete", table: "entry" });
});

test("the client exports only its two pools, so no file gets the schema module from it", async () => {
  const source = await Bun.file(path.resolve(import.meta.dir, "..", CLIENT)).text();
  const { staticExports } = parseSync(CLIENT, source).module;
  const exported = staticExports.flatMap(({ entries }) =>
    entries.map(({ exportName }) => exportName.name ?? exportName.kind),
  );
  expect(exported).toEqual(["db", "customPlanDb"]);
});

describe("a production file", () => {
  test.each([
    ["apps/server/src/lib/item-database.ts"],
    ["apps/web/src/main.tsx"],
    ["packages/db/src/scripts/seed.js"],
    ["packages/db/src/scripts/push.mjs"],
    ["apps/server/src/lib/legacy.cjs"],
    ["packages/db/src/schema/figure.mts"],
    ["packages/db/src/schema/figure.cts"],
    ["apps/web/src/legacy.jsx"],
  ])("is read: %s", (file) => {
    expect(isProduction(file)).toBe(true);
  });

  test.each([
    ["apps/server/src/lib/item-database.test.ts"],
    ["apps/server/src/domain/kernel.type-test.ts"],
    ["packages/db/src/scripts/seed.test.mts"],
    ["apps/server/test/database.ts"],
    ["apps/web/e2e/add.e2e.js"],
    ["packages/db/src/env.d.mts"],
    ["scripts/item-writers.test.ts"],
  ])("is skipped: %s", (file) => {
    expect(isProduction(file)).toBe(false);
  });
});

test(`only ${WRITER} writes ${TABLES.join(", ")}`, async () => {
  const root = path.resolve(import.meta.dir, "..");
  const listed = Bun.spawnSync(
    ["git", "ls-files", "--cached", "--others", "--exclude-standard", "apps", "packages"],
    { cwd: root },
  );
  expect(listed.exitCode).toBe(0);
  const files = listed.stdout
    .toString()
    .split("\n")
    .filter((file) => isProduction(file) && !OWNERSHIP_MIGRATION_FILES.has(file));
  expect(files).toContain(WRITER);

  const strays: string[] = [];
  const written = new Set<string>();
  for (const file of files) {
    const source = Bun.file(path.join(root, file));
    if (!(await source.exists())) continue;
    const found = itemWrites(file, await source.text());
    if (file === WRITER) {
      for (const { verb, table } of found) if (verb !== "re-export") written.add(table);
    }
    for (const { line, verb, table } of strayWrites(file, found)) {
      strays.push(`${file}:${line} ${verb} ${table}`);
    }
  }
  expect(strays).toEqual([]);
  expect([...written].toSorted()).toEqual([...TABLES].toSorted());
});
