import { describe, expect, test } from "bun:test";
import path from "node:path";
import { Glob } from "bun";
import { parseSync, Visitor } from "oxc-parser";
import type { CallExpression, JSXElement, JSXOpeningElement, Node } from "oxc-parser";
import { CODE_FILE, TEST_FILE } from "./code-files";

// Pictures of the app and of a chart, which hold nothing a person can type in or open.
const PICTURES = /^apps\/web\/src\/components\/(?:demos|evilcharts|homepage|showcase|stageshow)\//u;

type Callback = Extract<Node, { type: "ArrowFunctionExpression" | "FunctionExpression" }>;

const isCallback = (node: Node | undefined): node is Callback =>
  node?.type === "ArrowFunctionExpression" || node?.type === "FunctionExpression";

const nameOf = (node: Node | undefined): string | undefined =>
  node?.type === "Identifier" ? node.name : undefined;

const callbackOf = ({ arguments: given }: CallExpression) =>
  given.find((argument) => isCallback(argument));

/** A list's name for each row's position, unless it has no rows to tell apart or they never move. */
function positionIn({ callee }: CallExpression, { params }: Callback): string | undefined {
  const [item, position] = params;
  const readsItem = item !== undefined && !nameOf(item)?.startsWith("_");
  const isConstant =
    callee.type === "MemberExpression" && /^[A-Z][A-Z\d_]*$/u.test(nameOf(callee.object) ?? "");
  return readsItem && !isConstant ? nameOf(position) : undefined;
}

function keyOf({ attributes }: JSXOpeningElement) {
  const [key] = attributes.flatMap((attribute) =>
    attribute.type === "JSXAttribute" && attribute.name.name === "key" ? [attribute.value] : [],
  );
  return key?.type === "JSXExpressionContainer" ? key.expression : undefined;
}

/** What `row.index` is read as. */
const OWN_POSITION = "ownPosition";

/** Every name some code reads: `row`, `id` and `i` in `${row.id}-${i}`. */
function readsOf(text: string): readonly string[] {
  const reads: string[] = [];
  new Visitor({
    Identifier: ({ name }) => {
      reads.push(name);
    },
  }).visit(parseSync("key.tsx", `(${text})`).program);
  return reads;
}

/** A component may hold anything. Of the elements, these keep what a person typed, chose or opened. */
const keepsState = (text: string) =>
  /<(?:[A-Z]|(?:input|textarea|select|details|dialog)\b)/u.test(
    text.replace(/^<(?:React\.)?Fragment\b/u, ""),
  );

/** A list's callback: what it calls the row and its position, and the constants it makes of them. */
type Row = {
  readonly position: string | undefined;
  readonly names: ReadonlySet<string>;
  readonly made: Map<string, string>;
};

/** What a key comes from, once each constant is read as what it was made of. */
function sourcesOf(source: string, made: ReadonlyMap<string, string>): readonly string[] {
  return readsOf(source.replaceAll(/\b\w+\.index\b/gu, OWN_POSITION)).flatMap((name) => {
    const from = made.get(name);
    if (from === undefined) return [name];
    return sourcesOf(from, new Map([...made].filter(([known]) => known !== name)));
  });
}

function positionKeys(file: string, text: string): string[] {
  const hits: string[] = [];
  const rows: Row[] = [];
  const at = (offset: number) => `${file}:${text.slice(0, offset).split("\n").length}`;
  new Visitor({
    CallExpression(call) {
      const callback = callbackOf(call);
      if (callback) {
        const [item] = callback.params;
        rows.push({
          position: positionIn(call, callback),
          names: new Set(item ? readsOf(`(${text.slice(item.start, item.end)}) => 0`) : []),
          made: new Map(),
        });
      }
      if (!/^use(?:React|Data)?Table$/u.test(nameOf(call.callee) ?? "")) return;
      const [options] = call.arguments;
      if (options?.type !== "ObjectExpression") return;
      const getRowId = options.properties.find(
        (property) => property.type === "Property" && nameOf(property.key) === "getRowId",
      );
      const rowId = getRowId?.type === "Property" ? getRowId.value : undefined;
      if (rowId === undefined)
        hits.push(`${at(call.start)} has no getRowId, so each row's id is its position`);
      else if (isCallback(rowId) && rowId.params.length > 1)
        hits.push(`${at(rowId.start)} makes a row's id from its position`);
    },
    "CallExpression:exit"(call) {
      if (callbackOf(call)) rows.pop();
    },
    VariableDeclarator({ id, init }) {
      const name = nameOf(id);
      if (name && init) rows.at(-1)?.made.set(name, text.slice(init.start, init.end));
    },
    JSXElement(element: JSXElement) {
      const key = keyOf(element.openingElement);
      if (!key || !keepsState(text.slice(element.start, element.end))) return;
      const { position, names, made } = rows.at(-1) ?? { names: new Set(), made: new Map() };
      const sources = sourcesOf(text.slice(key.start, key.end), made);
      const isPlace = (name: string) => name === OWN_POSITION || name === position;
      if (sources.some(isPlace) && !sources.some((name) => names.has(name)))
        hits.push(`${at(key.start)} keys a row on its position`);
    },
  }).visit(parseSync(file, text).program);
  return hits;
}

describe("a key made from a position", () => {
  const keyed = (body: string) => positionKeys("fixture.tsx", body).length;

  test("is found, however the position is read", () => {
    expect(keyed("rows.map((row, i) => <Row key={i} row={row} />)")).toBe(1);
    expect(keyed(`rows.map((row, i) => { return <Row key={"row-" + i} row={row} />; })`)).toBe(1);
    expect(keyed("rows.map((row, i) => <li key={String(i)}><Row row={row} /></li>)")).toBe(1);
    expect(keyed("rows.map((row) => <Row key={row.index} row={row} />)")).toBe(1);
    expect(keyed(`rows.map((row, i) => <Row key={\`\${listId}-\${i}\`} row={row} />)`)).toBe(1);
    expect(
      keyed(
        `rows.map((row, i) => { const key = \`n-\${i}\`; return <Row key={key} row={row} />; })`,
      ),
    ).toBe(1);
    expect(keyed("rows.map((row, i) => <li key={i}><input value={row} /></li>)")).toBe(1);
    expect(keyed("rows.map((row, i) => <input key={i} defaultValue={row} />)")).toBe(1);
    expect(keyed("rows.map(({ id }, i) => <Fragment key={i}><Row id={id} /></Fragment>)")).toBe(1);
  });

  test("is fine where rows cannot move or hold nothing", () => {
    expect(keyed("rows.map((row, i) => <Row key={row.id} at={i} />)")).toBe(0);
    expect(keyed(`rows.map((row, i) => <Row key={\`\${row.id}-\${i}\`} />)`)).toBe(0);
    expect(
      keyed(`rows.map((row, i) => { const id = row.id; return <Row key={\`\${id}-\${i}\`} />; })`),
    ).toBe(0);
    expect(keyed("Array.from({ length: 3 }, (_, i) => <Skeleton key={i} />)")).toBe(0);
    expect(keyed("CARD_LINES.map((line, i) => <Line key={i} line={line} />)")).toBe(0);
    expect(keyed("urls.map((url, i) => <img key={i} src={url} />)")).toBe(0);
  });

  test("is found in a table that numbers its rows", () => {
    expect(keyed("useReactTable({ data, columns })")).toBe(1);
    expect(keyed("useReactTable({ data, getRowId: (_row, i) => String(i) })")).toBe(1);
    expect(keyed("useReactTable({ data, getRowId: (row) => row.id })")).toBe(0);
  });
});

test("every list keys its rows on what they are, not on where they are", async () => {
  const root = path.resolve(import.meta.dir, "..");
  const found: string[] = [];
  let seen = 0;
  for (const file of new Glob(`apps/web/src/**/${CODE_FILE}`).scanSync({ cwd: root })) {
    if (PICTURES.test(file) || TEST_FILE.test(file)) continue;
    seen += 1;
    found.push(...positionKeys(file, await Bun.file(path.join(root, file)).text()));
  }
  expect(seen).toBeGreaterThan(200);
  if (found.length > 0)
    throw new Error(
      `When a row leaves or moves, a key made from its position gives its open editor, half-typed text and focus to the next row. Key it on the row's own id:\n${found.join("\n")}`,
    );
});
