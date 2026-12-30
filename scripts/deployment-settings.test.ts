import { expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";
import { IS_CODE, IS_DECLARATION, TEST_FILE } from "./code-files";

const root = path.resolve(import.meta.dir, "..");

/** Services every deployment talks to at the same address. */
const SHARED_SERVICES = [
  "amazonaws.com",
  "challenges.cloudflare.com",
  "static.cloudflareinsights.com",
  "myfigurecollection.net",
  // The names of the web's own formats, such as SVG's.
  "www.w3.org",
];
/** Loopback, and the names RFC 2606 sets aside for examples. */
const NOBODYS = ["localhost", "127.0.0.1", "example.com", "example.org"];

const SERVER_CODE = /^(?:apps\/server|packages\/(?!config\/|db\/src\/item-ownership\/seed))/u;
const SETTINGS = /^packages\/env\/src\//u;
const NOT_OURS = /\/(?:test|e2e)\//u;
const isProduction = (file: string) =>
  IS_CODE.test(file) && !TEST_FILE.test(file) && !IS_DECLARATION.test(file) && !NOT_OURS.test(file);
/** Its default is the address of the one site the stores' extension works on. */
const EXTENSION_SETTINGS = "packages/env/src/extension.ts";

const ADDRESS = /(?:\bhttps?:\/\/|[\w.+-]@)([a-z\d-]+(?:\.[a-z\d-]+)*)?/giu;

const isKnown = (host: string) =>
  [...SHARED_SERVICES, ...NOBODYS].some((known) => host === known || host.endsWith(`.${known}`));

/** Text of a string or template, with `…` where a value is put in, which may hold a host. */
function textOf(node: Node): string | undefined {
  if (node.type === "Literal") return String(node.value);
  if (node.type === "TemplateLiteral")
    return node.quasis.map((part) => part.value.cooked).join("…");
  return undefined;
}

function strangeHosts(text: string): string[] {
  return [...text.matchAll(ADDRESS)].flatMap(([whole, host = ""]) => {
    const after = text.slice(text.indexOf(whole) + whole.length);
    const suffix = /^…[^/\s]*?\.([a-z\d-]+(?:\.[a-z\d-]+)+)(?=[/\s]|$)/iu.exec(after)?.[1];
    const named = suffix ?? host;
    return named === "" || isKnown(named) ? [] : [named];
  });
}

const isSettingRead = (node: Node): boolean =>
  node.type === "MemberExpression" &&
  node.object.type === "Identifier" &&
  node.object.name === "env";

/** An address or a name with parts, such as a bucket's, and not one word such as a log level. */
const isDeploymentValue = (text: string | undefined) => /\w[.@/:-]\w/u.test(text ?? "");

/** The values code writes in where only a deployment's owner knows the right one. */
function writtenIn(file: string, source: string): string[] {
  const found: string[] = [];
  const report = (node: Node, problem: string) =>
    found.push(`${file}:${source.slice(0, node.start).split("\n").length} ${problem}`);
  const hosts = (node: Node) => {
    for (const host of strangeHosts(textOf(node) ?? "")) report(node, `writes in ${host}`);
  };
  const inSettings = SETTINGS.test(file);
  const { program } = parseSync(file, source);
  const constants = new Map<string, Node>();
  new Visitor({
    VariableDeclarator({ id, init }) {
      if (id.type === "Identifier" && init) constants.set(id.name, init);
    },
  }).visit(program);
  new Visitor({
    CallExpression({ callee, arguments: args }) {
      const isDefault =
        callee.type === "MemberExpression" &&
        callee.property.type === "Identifier" &&
        ["default", "prefault", "catch"].includes(callee.property.name);
      if (inSettings && isDefault) for (const arg of args) hosts(arg);
    },
    Literal(node) {
      if (!inSettings) hosts(node);
    },
    TemplateLiteral(node) {
      if (!inSettings) hosts(node);
    },
    LogicalExpression(node) {
      const { right } = node;
      const text = textOf((right.type === "Identifier" && constants.get(right.name)) || right);
      if (isSettingRead(node.left) && text && !text.includes("…"))
        report(node, "gives a setting a value for when it is left out");
    },
    ConditionalExpression(node) {
      const texts = [node.consequent, node.alternate].map(textOf);
      const asked = source.slice(node.test.start, node.test.end);
      if (/\benv\.NODE_ENV\b/u.test(asked) && texts.some(isDeploymentValue))
        report(node, "picks a value by NODE_ENV");
    },
  }).visit(program);
  return found;
}

const listed = Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard", "apps", "packages"], {
  cwd: root,
});
const production = listed.stdout.toString().split("\n").filter(isProduction);
const sources = new Map<string, string>();
for (const file of production) {
  const source = Bun.file(path.join(root, file));
  if (await source.exists()) sources.set(file, await source.text());
}

test.each([
  ['send({ from: "shop <noreply@shop.example>" });', 1],
  [`const link = \`https://shop.example/reset?token=\${token}\`;`, 1],
  [`const picture = \`https://\${bucket}.pictures.example/\${key}\`;`, 1],
  ['const bucket = env.BUCKET || "pictures";', 1],
  ['const bucket = env.NODE_ENV === "production" ? "shop-live" : "shop-test";', 1],
  ['const bucket = !(env.NODE_ENV === "test") ? named : "shop-test";', 1],
  ['const NAME = "pictures"; const bucket = env.BUCKET ?? NAME;', 1],
  ['const level = env.NODE_ENV === "production" ? "info" : "debug";', 0],
  [`const picture = \`https://\${bucket}.s3.\${region}.amazonaws.com\`;`, 0],
  [`const link = \`\${env.BETTER_AUTH_URL}/reset\`; log("http://localhost:3000");`, 0],
  ['const plugins = env.NODE_ENV === "production" ? [] : [docs()];', 0],
])("in %s it finds %d values", (source, count) => {
  expect(writtenIn("apps/server/src/fixture.ts", source)).toHaveLength(count);
});

test("a default in packages/env may not be one deployment's address", () => {
  const file = "packages/env/src/fixture.ts";
  expect(writtenIn(file, 'z.string().default("noreply@shop.example")')).toHaveLength(1);
  expect(writtenIn(file, 'fail("use an origin such as https://shop.example")')).toEqual([]);
});

test("the server writes in no address or value that differs for each deployment", () => {
  const found = [...sources]
    .filter(([file]) => SERVER_CODE.test(file) && file !== EXTENSION_SETTINGS)
    .flatMap(([file, source]) => writtenIn(file, source));
  if (found.length > 0)
    throw new Error(
      `Each deployment has its own address, sender and bucket, so read them from a setting in packages/env. If every deployment uses the same address, such as a page of a library's docs, add its host to SHARED_SERVICES in this test:\n${found.join("\n")}`,
    );
});

test("every setting packages/env declares is read, so none is asked for and then ignored", () => {
  const declared = [...sources]
    .filter(([file]) => SETTINGS.test(file))
    .flatMap(([, source]) => [...source.matchAll(/^\s+([A-Z][A-Z\d_]+): /gmu)])
    .map(([, name = ""]) => name);
  expect(declared.length).toBeGreaterThan(20);
  const code = [...sources].filter(([file]) => !SETTINGS.test(file)).map(([, source]) => source);
  const ignored = declared.filter((name) => {
    const read = new RegExp(`\\benv\\.${name}\\b`, "u");
    return !code.some((source) => read.test(source));
  });
  expect(ignored).toEqual([]);
});
