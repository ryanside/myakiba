import { expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";

const root = path.resolve(import.meta.dir, "..");
const NOT_PRODUCTION = /\.(?:type-)?test\.tsx?$|\.d\.ts$|\/(?:test|e2e)\//u;

/** Fields that hold what a person or a log reads, whatever the object around them is for. */
const MESSAGE_FIELDS = new Set(["message", "msg", "fallback", "empty", "successTitle"]);
/** Fields that do so only in a toast. A form's title starts empty. */
const TOAST_FIELDS = new Set(["title", "description"]);
const TOAST = /[tT]oast$/u;
const ERROR_CLASS = /(?:Error|Exception)$/u;
/** Functions that take the message by its place, and that place. */
const MESSAGE_ARGUMENT = new Map([
  ["panic", 0],
  ["dataOf", 1],
  ["shownMessageOf", 1],
  ["messageAs", 1],
  ["explained", 1],
  ["Failure", 2],
]);

const nameOf = (node: Node): string | undefined => {
  if (node.type === "Identifier") return node.name;
  if (node.type === "Literal") return String(node.value);
  return node.type === "MemberExpression" && !node.computed ? nameOf(node.property) : undefined;
};

/** What an expression can come to, as far as the file and the constants of others show. */
function outcomes(node: Node, constants: ReadonlyMap<string, Node>): Node[] {
  const all = (...nodes: (Node | null | undefined)[]) =>
    nodes.flatMap((each) => (each ? outcomes(each, constants) : []));
  switch (node.type) {
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
    case "ParenthesizedExpression":
      return all(node.expression);
    case "ConditionalExpression":
      return all(node.consequent, node.alternate);
    case "LogicalExpression":
      return node.operator === "||" ? all(node.right) : all(node.left, node.right);
    case "ArrowFunctionExpression":
    case "FunctionExpression": {
      if (!node.body) return [];
      if (node.body.type !== "BlockStatement") return all(node.body);
      const returned: Node[] = [];
      new Visitor({
        ReturnStatement(statement) {
          if (statement.argument) returned.push(statement.argument);
        },
      }).visit({ type: "Program", body: node.body.body } as never);
      return all(...returned);
    }
    case "Identifier": {
      const value = constants.get(node.name);
      if (!value) return [node];
      return outcomes(value, new Map([...constants].filter(([name]) => name !== node.name)));
    }
    case "MemberExpression": {
      const texts = node.object.type === "Identifier" && constants.get(node.object.name);
      if (!texts) return [node];
      const [table] = outcomes(texts, new Map());
      if (table?.type !== "ObjectExpression") return [node];
      const key = node.computed ? undefined : nameOf(node.property);
      return table.properties.flatMap((property) =>
        property.type === "Property" && (key === undefined || nameOf(property.key) === key)
          ? all(property.value)
          : [],
      );
    }
    default:
      return [node];
  }
}

const isEmptyText = (node: Node) =>
  (node.type === "Literal" && node.raw !== "null" && String(node.value).trim() === "") ||
  (node.type === "TemplateLiteral" &&
    node.expressions.length === 0 &&
    node.quasis.every((part) => part.value.raw.trim() === ""));

const constantsOf = (file: string, source: string) => {
  const found = new Map<string, Node>();
  new Visitor({
    VariableDeclaration(node) {
      if (node.kind !== "const") return;
      for (const { id, init } of node.declarations)
        if (id.type === "Identifier" && init) found.set(id.name, init);
    },
  }).visit(parseSync(file, source).program);
  return found;
};

function emptyMessages(
  file: string,
  source: string,
  elsewhere: ReadonlyMap<string, Node> = new Map(),
): string[] {
  const found = new Set<string>();
  const { program } = parseSync(file, source);
  const constants = new Map(constantsOf(file, source));
  const check = (node: Node | undefined) => {
    if (node && outcomes(node, constants).some(isEmptyText))
      found.add(`${file}:${source.slice(0, node.start).split("\n").length}`);
  };
  const toastTexts = (node: Node | undefined) => {
    for (const toast of node ? outcomes(node, constants) : []) {
      if (toast.type !== "ObjectExpression") continue;
      for (const property of toast.properties)
        if (property.type === "Property" && TOAST_FIELDS.has(nameOf(property.key) ?? ""))
          check(property.value);
    }
  };
  const raised = (node: Extract<Node, { type: "NewExpression" | "CallExpression" }>) => {
    const name = nameOf(node.callee) ?? "";
    const [first] = node.arguments;
    if (ERROR_CLASS.test(name) && !name.startsWith("is")) {
      const isBuiltIn = name in globalThis;
      if (isBuiltIn && !first)
        found.add(`${file}:${source.slice(0, node.start).split("\n").length}`);
      else check(name === "AggregateError" ? node.arguments[1] : first);
    }
    check(node.arguments[MESSAGE_ARGUMENT.get(name) ?? Number.MAX_SAFE_INTEGER]);
    if (node.callee.type === "MemberExpression" && nameOf(node.callee.object) === "toast")
      for (const argument of node.arguments) toastTexts(argument);
  };
  new Visitor({
    ImportSpecifier({ imported, local }) {
      const value = elsewhere.get(nameOf(imported) ?? "");
      if (value) constants.set(local.name, value);
    },
  }).visit(program);
  new Visitor({
    NewExpression: raised,
    CallExpression: raised,
    Property({ key, value }) {
      const name = nameOf(key) ?? "";
      if (MESSAGE_FIELDS.has(name)) check(value);
      if (TOAST.test(name)) toastTexts(value);
    },
  }).visit(program);
  return [...found];
}

test.each([
  `throw new Error("");`,
  `throw new TypeError();`,
  `throw new Error(cause?.message ?? "");`,
  `panic(\`\`);`,
  `new ApiRejected({ status, message: "" });`,
  `call(request, { fallback: "Failed to load", empty: " " });`,
  `dataOf(request, "");`,
  `const NONE = ""; dataOf(request, NONE);`,
  `import { NONE as text } from "./texts"; dataOf(request, text);`,
  `class Gone extends Failure("Gone", "not_found", ({ id }) => (id ? "It is gone" : "")) {}`,
  `const TEXT = { gone: "It is gone", full: "" } as const; super({ message: TEXT[code] });`,
  `log.info({ msg: "" });`,
  `toast.add({ type: "error", title: failed ? "" : "Saved" });`,
  `defineCommand({ failureToast: () => { return { title: "" }; } });`,
  `defineCommand({ successTitle: ({ count }) => (count > 1 ? "Saved" : "") });`,
])("an empty message is found in %s", (source) => {
  const elsewhere = constantsOf("texts.ts", `export const NONE = "";`);
  expect(emptyMessages("fixture.ts", source, elsewhere)).toHaveLength(1);
});

test.each([
  `throw new Error("Out of paper", { cause });`,
  `throw new Error(String(cause));`,
  `new ApiRejected({ status, message });`,
  `const TEXT = { gone: "It is gone", full: "" } as const; super({ message: TEXT.gone });`,
  `useForm({ defaultValues: { title: "", description: "" } });`,
  `if (isTaggedError()) return;`,
  `defineCommand({ successTitle: ({ count }) => (count > 1 ? "Saved" : undefined) });`,
])("no empty message is found in %s", (source) => {
  expect(emptyMessages("fixture.ts", source)).toEqual([]);
});

test("no error, log line or toast can have an empty message, so each says what went wrong", async () => {
  const listed = Bun.spawnSync(
    ["git", "ls-files", "-co", "--exclude-standard", "apps", "packages"],
    { cwd: root },
  );
  const sources = new Map<string, string>();
  for (const file of listed.stdout.toString().split("\n")) {
    if (!/\.tsx?$/u.test(file) || NOT_PRODUCTION.test(file)) continue;
    const source = Bun.file(path.join(root, file));
    if (await source.exists()) sources.set(file, await source.text());
  }
  expect(sources.size).toBeGreaterThan(500);
  const elsewhere = new Map<string, Node>();
  for (const [file, source] of sources) {
    if (!source.includes("export const")) continue;
    for (const [name, value] of constantsOf(file, source))
      if (outcomes(value, new Map()).some(isEmptyText)) elsewhere.set(name, value);
  }
  const found = [...sources].flatMap(([file, source]) => emptyMessages(file, source, elsewhere));
  expect(found).toEqual([]);
});
