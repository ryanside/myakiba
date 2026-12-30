import { expect, test } from "bun:test";
import path from "node:path";
import { parseSync, Visitor } from "oxc-parser";
import type { Node } from "oxc-parser";

const root = path.resolve(import.meta.dir, "..");
/** packages/env stops the server when a setting does not parse, which is what it is for. */
const PRODUCTION =
  /^(?:apps\/(?:web|server)\/src|apps\/extension\/(?:lib|entrypoints)|packages\/(?!env\/)[^/]+\/src)\/.+\.tsx?$/u;
const NOT_PRODUCTION = /\.(?:type-)?test\.tsx?$|\.d\.ts$/u;

/** Parsers that answer null or NaN for text they cannot read. JSON.parse throws, and the lint refuses it. */
const NEVER_THROW = new Set(["Date", "URL", "path", "JSON"]);
const THROWING_METHODS = new Set(["parse", "parseAsync"]);
const THROWING_FUNCTIONS = new Set(["decodeURIComponent", "decodeURI", "atob", "BigInt"]);

/** The parses of a value the code itself made or has checked, and how many each file has. */
const TRUSTED = new Map([
  // The extension's own request, set just before it injects the script that reads it.
  ["apps/extension/lib/collect.ts", 1],
  // A build step reads the manifest that the same build wrote.
  ["apps/extension/lib/manifest-policy.ts", 1],
  // The path and query of an address already read, on an origin from the settings.
  ["apps/extension/lib/origins.ts", 1],
  // The address of the request the server is answering.
  ["apps/server/src/boundary/private-api.ts", 1],
  // The digits of a number.
  ["apps/server/src/lib/item-details.ts", 1],
  // Callers pass a path that isInternalPath let through, on the page's own origin.
  ["apps/web/src/lib/auth-redirect-url.ts", 2],
  // Every value left has already parsed on its own.
  ["apps/web/src/lib/read-search.ts", 1],
  // The route has answered not found for every other name before anything loads or shows.
  ["apps/web/src/routes/(app)/analytics_.$sectionName.tsx", 1],
]);

const nameOf = (node: Node): string | undefined => {
  if (node.type === "Identifier") return node.name;
  if (node.type === "MemberExpression" && !node.computed) return nameOf(node.property);
  return node.type === "Literal" ? String(node.value) : undefined;
};

/** A literal address, a setting packages/env has checked, or the request's own address. */
function isKnownAddress(node: Node | undefined): boolean {
  if (node?.type === "Literal") return true;
  if (node?.type !== "MemberExpression" || node.object.type !== "Identifier") return false;
  const { name } = node.object;
  return name === "env" || (name === "request" && nameOf(node.property) === "url");
}

/** Lines that parse with something that throws, where no `try` turns the throw into an answer. */
function unhandledParses(file: string, source: string): string[] {
  const parses: Node[] = [];
  const handled: { readonly start: number; readonly end: number }[] = [];
  const isResultTry = (node: Node) =>
    node.type === "MemberExpression" &&
    nameOf(node.object) === "Result" &&
    ["try", "tryPromise"].includes(nameOf(node.property) ?? "");
  new Visitor({
    TryStatement({ block, handler }) {
      if (handler) handled.push(block);
    },
    CallExpression(node) {
      if (isResultTry(node.callee)) {
        const [work] = node.arguments;
        const tried =
          work?.type === "ObjectExpression"
            ? work.properties.find(
                (property) => property.type === "Property" && nameOf(property.key) === "try",
              )
            : work;
        if (tried) handled.push(tried);
      }
      if (node.callee.type === "Identifier" && THROWING_FUNCTIONS.has(node.callee.name))
        parses.push(node);
    },
    // Found without its call too: `validateSearch: schema.parse` throws as well.
    MemberExpression(node) {
      if (!THROWING_METHODS.has(nameOf(node) ?? "")) return;
      if (!NEVER_THROW.has(nameOf(node.object) ?? "")) parses.push(node);
    },
    NewExpression(node) {
      if (nameOf(node.callee) === "URL" && !isKnownAddress(node.arguments[0])) parses.push(node);
    },
  }).visit(parseSync(file, source).program);
  return parses
    .filter(({ start, end }) => !handled.some((each) => each.start <= start && end <= each.end))
    .map(({ start }) => `${file}:${source.slice(0, start).split("\n").length}`);
}

test.each([
  `const section = sectionSchema.parse(params.section);`,
  `const page = await pageSchema.parseAsync(message.data);`,
  `const page = z.parse(pageSchema, message.data);`,
  `createFileRoute("/")({ validateSearch: searchSchema.parse });`,
  `const rows = stored.map(rowSchema.parse);`,
  `const { origin } = new URL(sender.url);`,
  `const name = decodeURIComponent(cookie);`,
  `try { read(); } finally { stop(); pageSchema.parse(message); }`,
  `Result.try({ try: () => read(), catch: (cause) => causeSchema.parse(cause) });`,
])("a throw nobody handles is found in %s", (source) => {
  expect(unhandledParses("fixture.ts", source)).toHaveLength(1);
});

test.each([
  `const section = sectionSchema.safeParse(params.section);`,
  `const url = URL.parse(sender.url); const time = Date.parse(text);`,
  `try { pageSchema.parse(message); } catch { return null; }`,
  `Result.try(() => pageSchema.parse(message));`,
  `Result.try({ try: () => new URL(text), catch: () => new BadAddress() });`,
  `const { pathname } = new URL(request.url);`,
  `const { origin } = new URL(env.BETTER_AUTH_URL);`,
])("nothing is found in %s", (source) => {
  expect(unhandledParses("fixture.ts", source)).toEqual([]);
});

test("a value from outside is never parsed by something that throws, or it ends in an error screen or a 500", async () => {
  const listed = Bun.spawnSync(
    ["git", "ls-files", "-co", "--exclude-standard", "apps", "packages"],
    { cwd: root },
  );
  const files = listed.stdout
    .toString()
    .split("\n")
    .filter((file) => PRODUCTION.test(file) && !NOT_PRODUCTION.test(file));
  expect(files.length).toBeGreaterThan(500);
  const unhandled: string[] = [];
  const trusted = new Map<string, number>();
  for (const file of files) {
    const source = Bun.file(path.join(root, file));
    if (!(await source.exists())) continue;
    const found = unhandledParses(file, await source.text());
    if (TRUSTED.has(file)) trusted.set(file, found.length);
    if (found.length > (TRUSTED.get(file) ?? 0)) unhandled.push(...found);
  }
  // Use safeParse, URL.parse or parseJson and answer the failure, or do it inside Result.try.
  expect(unhandled).toEqual([]);
  expect(Object.fromEntries(trusted)).toEqual(Object.fromEntries(TRUSTED));
});
