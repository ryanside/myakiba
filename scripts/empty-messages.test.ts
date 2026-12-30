import { expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";
import { IS_CODE, IS_DECLARATION, TEST_FILE } from "./code-files";

const root = path.resolve(import.meta.dir, "..");
const NOT_OURS = /\/(?:test|e2e)\//u;
const isProduction = (file: string) =>
  IS_CODE.test(file) && !TEST_FILE.test(file) && !IS_DECLARATION.test(file) && !NOT_OURS.test(file);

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

/** The value behind each name that is read, where that name is a constant. */
type Values = ReadonlyMap<Node, Node>;
const NONE_KNOWN: Values = new Map();

/** What an expression can come to, as far as the file and the constants of others show. */
function outcomes(node: Node, constants: Values): Node[] {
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
      const value = constants.get(node);
      if (!value) return [node];
      return outcomes(value, new Map([...constants].filter(([, known]) => known !== value)));
    }
    case "MemberExpression": {
      const texts = constants.get(node.object);
      if (!texts) return [node];
      const [table] = outcomes(texts, NONE_KNOWN);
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

/** The constants a file has outside every function, which others can import. */
const exportsOf = (file: string, source: string) => {
  const found = new Map<string, Node>();
  for (const statement of parseSync(file, source).program.body) {
    if (statement.type !== "ExportNamedDeclaration") continue;
    if (statement.declaration?.type !== "VariableDeclaration") continue;
    for (const { id, init } of statement.declaration.declarations)
      if (id.type === "Identifier" && init) found.set(id.name, init);
  }
  return found;
};

type Program = ReturnType<typeof parseSync>["program"];
type Declared = { readonly scope: Node; readonly value: Node | undefined };

/** Reads each name as the declaration nearest around it, so one function's `text` is not another's. */
function valuesOf(program: Program, elsewhere: ReadonlyMap<string, Node>): Values {
  const declared = new Map<string, Declared[]>();
  const names: Extract<Node, { type: "Identifier" }>[] = [];
  const scopes: Node[] = [program];
  const declare = (name: string, value?: Node, scope: Node = scopes.at(-1) ?? program) => {
    declared.set(name, [...(declared.get(name) ?? []), { scope, value }]);
  };
  const enter = (node: Node) => {
    scopes.push(node);
  };
  const leave = () => {
    scopes.pop();
  };
  const enterFunction = (node: Node & { readonly params: readonly Node[] }) => {
    enter(node);
    for (const param of node.params) if (param.type === "Identifier") declare(param.name);
  };
  new Visitor({
    BlockStatement: enter,
    "BlockStatement:exit": leave,
    ForOfStatement: enter,
    "ForOfStatement:exit": leave,
    ArrowFunctionExpression: enterFunction,
    "ArrowFunctionExpression:exit": leave,
    FunctionExpression: enterFunction,
    "FunctionExpression:exit": leave,
    FunctionDeclaration: enterFunction,
    "FunctionDeclaration:exit": leave,
    // A name taken out of an object, such as `({ text }) =>`, is no constant.
    ObjectPattern({ properties }) {
      for (const property of properties)
        if (property.type === "Property" && property.value.type === "Identifier")
          declare(property.value.name);
    },
    ImportSpecifier({ imported, local }) {
      declare(local.name, elsewhere.get(nameOf(imported) ?? ""), program);
    },
    VariableDeclaration({ kind, declarations }) {
      for (const { id, init } of declarations)
        if (id.type === "Identifier")
          declare(id.name, kind === "const" ? (init ?? undefined) : undefined);
    },
    Identifier(node) {
      names.push(node);
    },
  }).visit(program);
  const values = new Map<Node, Node>();
  for (const node of names) {
    const nearest = declared
      .get(node.name)
      ?.filter(({ scope }) => scope.start <= node.start && node.end <= scope.end)
      .toSorted((a, b) => b.scope.start - a.scope.start)[0];
    if (nearest?.value) values.set(node, nearest.value);
  }
  return values;
}

function emptyMessages(
  file: string,
  source: string,
  elsewhere: ReadonlyMap<string, Node> = new Map(),
): string[] {
  const found = new Set<string>();
  const { program } = parseSync(file, source);
  /** What a form starts with. Its message is what a person has yet to write. */
  const forms: Node[] = [];
  new Visitor({
    Property({ key, value }) {
      if (nameOf(key) === "defaultValues") forms.push(value);
    },
  }).visit(program);
  const constants = valuesOf(program, elsewhere);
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
    NewExpression: raised,
    CallExpression: raised,
    Property({ key, value }) {
      const name = nameOf(key) ?? "";
      const isInForm = forms.some((form) => form.start <= value.start && value.end <= form.end);
      if (MESSAGE_FIELDS.has(name) && !isInForm) check(value);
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
  `function fail() { const text = ""; panic(text); } function draft() { const text = "a"; }`,
  `import { NONE as text } from "./texts"; dataOf(request, text);`,
  `class Gone extends Failure("Gone", "not_found", ({ id }) => (id ? "It is gone" : "")) {}`,
  `const TEXT = { gone: "It is gone", full: "" } as const; super({ message: TEXT[code] });`,
  `log.info({ msg: "" });`,
  `toast.add({ type: "error", title: failed ? "" : "Saved" });`,
  `defineCommand({ failureToast: () => { return { title: "" }; } });`,
  `defineCommand({ successTitle: ({ count }) => (count > 1 ? "Saved" : "") });`,
])("an empty message is found in %s", (source) => {
  const elsewhere = exportsOf("texts.ts", `export const NONE = "";`);
  expect(emptyMessages("fixture.ts", source, elsewhere)).toHaveLength(1);
});

test.each([
  `throw new Error("Out of paper", { cause });`,
  `throw new Error(String(cause));`,
  `new ApiRejected({ status, message });`,
  `const TEXT = { gone: "It is gone", full: "" } as const; super({ message: TEXT.gone });`,
  `useForm({ defaultValues: { title: "", description: "", message: "" } });`,
  `if (isTaggedError()) return;`,
  `function fail() { const text = "Not saved"; panic(text); } function draft() { const text = ""; }`,
  `const text = ""; function fail(text: string) { panic(text); }`,
  `const text = ""; const fail = ({ text }: Failed) => panic(text);`,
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
    if (!isProduction(file)) continue;
    const source = Bun.file(path.join(root, file));
    if (await source.exists()) sources.set(file, await source.text());
  }
  expect(sources.size).toBeGreaterThan(500);
  const elsewhere = new Map<string, Node>();
  for (const [file, source] of sources) {
    if (!source.includes("export const")) continue;
    for (const [name, value] of exportsOf(file, source))
      if (outcomes(value, NONE_KNOWN).some(isEmptyText)) elsewhere.set(name, value);
  }
  const found = [...sources].flatMap(([file, source]) => emptyMessages(file, source, elsewhere));
  if (found.length > 0)
    throw new Error(
      `A person or a log would read an empty message here. Say what failed, or leave the message out so that its fallback shows:\n${found.join("\n")}`,
    );
});
