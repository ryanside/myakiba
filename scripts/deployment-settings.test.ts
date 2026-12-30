import { expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";

const root = path.resolve(import.meta.dir, "..");

/** Services every deployment talks to at the same address. */
const SHARED_SERVICES = [
  "amazonaws.com",
  "challenges.cloudflare.com",
  "static.cloudflareinsights.com",
  "myfigurecollection.net",
];
/** Loopback, and the names RFC 2606 sets aside for examples. */
const NOBODYS = ["localhost", "127.0.0.1", "example.com", "example.org"];

const SERVER_CODE = /^(?:apps\/server|packages\/(?!config\/|db\/src\/item-ownership\/seed))/u;
const SETTINGS = /^packages\/env\/src\//u;
const NOT_PRODUCTION = /\.(?:type-)?test\.tsx?$|\.d\.ts$|\/(?:test|e2e)\//u;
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

/** The values code writes in where only a deployment's owner knows the right one. */
function writtenIn(file: string, source: string): string[] {
  const found: string[] = [];
  const report = (node: Node, problem: string) =>
    found.push(`${file}:${source.slice(0, node.start).split("\n").length} ${problem}`);
  const hosts = (node: Node) => {
    for (const host of strangeHosts(textOf(node) ?? "")) report(node, `writes in ${host}`);
  };
  const inSettings = SETTINGS.test(file);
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
      const text = textOf(node.right);
      if (isSettingRead(node.left) && text && !text.includes("…"))
        report(node, "gives a setting a value for when it is left out");
    },
    ConditionalExpression(node) {
      const texts = [node.consequent, node.alternate].map(textOf);
      const asked = source.slice(node.test.start, node.test.end);
      if (/\benv\.NODE_ENV\b/u.test(asked) && texts.some(Boolean))
        report(node, "picks a value by NODE_ENV");
    },
  }).visit(parseSync(file, source).program);
  return found;
}

const listed = Bun.spawnSync(["git", "ls-files", "-co", "--exclude-standard", "apps", "packages"], {
  cwd: root,
});
const production = listed.stdout
  .toString()
  .split("\n")
  .filter((file) => /\.tsx?$/u.test(file) && !NOT_PRODUCTION.test(file));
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
  ['const from = env.NODE_ENV === "production" ? "a" : "b";', 1],
  ['const from = !(env.NODE_ENV === "test") ? sender : "b";', 1],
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
  // Read it from a setting in packages/env, or list a service all deployments share above.
  expect(found).toEqual([]);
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
