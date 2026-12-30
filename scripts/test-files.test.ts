import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Glob } from "bun";
import { parseSync, Visitor } from "oxc-parser";
import { CODE_EXTENSIONS, CODE_FILE } from "./code-files";
import { webShard } from "./test-run";

const root = path.resolve(import.meta.dir, "..");
const NAMES = ["x.test", "x_test", "x.spec", "x_spec", "x-test", "x.tests", "test"];
const OTHER_EXTENSIONS = ["es6", "json", "jsonc", "toml", "yaml", "css", "html", "vue", "wasm"];
const BROWSER_CHECKS = /^apps\/[^/]+\/e2e\//u;
const RECORDS_ITSELF =
  'require("node:fs").appendFileSync(process.env.RAN, __filename + "\\n"); test("runs", () => {});';

setDefaultTimeout(30_000);

/** This repo with each test file emptied, and beside one test of each folder a file of every kind Bun might run. */
let copy: string;
let packages: readonly string[];

const tracked = (...patterns: string[]) =>
  Bun.spawnSync(["git", "ls-files", "-z", "--", ...patterns], { cwd: root })
    .stdout.toString()
    .split("\0")
    .filter(Boolean);

beforeAll(async () => {
  // Bun names files by their real path, and a Mac's temporary folder is a link.
  copy = await realpath(await mkdtemp(path.join(tmpdir(), "test-files-")));
  const { workspaces }: { workspaces: { packages: string[] } } = await Bun.file(
    path.join(root, "package.json"),
  ).json();
  packages = workspaces.packages.flatMap((pattern) => [
    ...new Glob(`${pattern}/package.json`).scanSync({ cwd: root }),
  ]);
  const configs = tracked("package.json", "*/package.json", "*bunfig.toml", "*test.env");
  for (const file of [...configs, "apps/web/test/slow-files.json"]) {
    await Bun.write(path.join(copy, file), Bun.file(path.join(root, file)));
    if (!file.endsWith("bunfig.toml")) continue;
    const { test: settings } = Bun.TOML.parse(await Bun.file(path.join(root, file)).text()) as {
      test: { preload?: string[] };
    };
    for (const preload of settings.preload ?? []) {
      await Bun.write(path.join(copy, path.dirname(file), preload), "");
    }
  }

  const tests = tracked().filter((file) => /[._](?:test|spec)\.\w+$/u.test(file));
  const suiteOf = (file: string) => file.split("/").slice(0, 2).join("/");
  const onePerSuite = new Map(
    tests.filter((file) => !BROWSER_CHECKS.test(file)).map((file) => [suiteOf(file), file]),
  );
  const kinds = NAMES.flatMap((name) =>
    [...CODE_EXTENSIONS, ...OTHER_EXTENSIONS].map((extension) => `${name}.${extension}`),
  );
  const planted = [...onePerSuite.values()].flatMap((file) =>
    kinds.map((kind) => path.join(path.dirname(file), "planted", kind)),
  );
  await Promise.all(
    [...tests, ...planted].map((file) => Bun.write(path.join(copy, file), RECORDS_ITSELF)),
  );
});

afterAll(() => rm(copy, { recursive: true, force: true }));

/** The test files a command runs, asked of Bun itself. */
async function ranBy(command: string, directory = "."): Promise<string[]> {
  const ran = path.join(copy, `${crypto.randomUUID()}.log`);
  await Bun.write(ran, "");
  const child = Bun.spawn(["sh", "-c", command], {
    cwd: path.join(copy, directory),
    env: {
      ...process.env,
      PATH: `${path.dirname(process.execPath)}:${process.env.PATH}`,
      RAN: ran,
    },
    stdout: "ignore",
    stderr: "pipe",
  });
  const [stderr, code] = await Promise.all([new Response(child.stderr).text(), child.exited]);
  expect(code, stderr).toBe(0);
  const files = await Bun.file(ran).text();
  return files
    .split("\n")
    .filter(Boolean)
    .map((file) => path.relative(copy, file))
    .toSorted();
}

test("the suites CI runs run every test file Bun finds, and the web shards every one of the web's", async () => {
  const found = await ranBy("bun test");
  const scriptOf = async (directory: string, name: string) => {
    const { scripts }: { scripts?: Record<string, string> } = await Bun.file(
      path.join(copy, directory, "package.json"),
    ).json();
    return scripts?.[name];
  };
  const run = await ranBy((await scriptOf(".", "test:tooling")) ?? "");
  let web: string[] = [];
  for (const directory of packages.map((manifest) => path.dirname(manifest))) {
    const script = await scriptOf(directory, "test");
    if (script === undefined) continue;
    const files = await ranBy(script, directory);
    run.push(...files);
    if (directory === "apps/web") web = files;
  }
  // CI runs no browser check.
  const wanted = found.filter((file) => !BROWSER_CHECKS.test(file));
  expect(wanted.filter((file) => !run.includes(file))).toEqual([]);

  const shards = await Promise.all([1, 2, 3, 4].map((index) => webShard(copy, index, 4)));
  const sharded = shards.flatMap(({ files }) => [...files]);
  expect(sharded.map((file) => path.relative(copy, file)).toSorted()).toEqual(web);

  const extensions = found.map((file) => path.extname(file).slice(1));
  expect([...new Set(extensions)].toSorted()).toEqual([...CODE_EXTENSIONS].toSorted());
});

/** The globs and patterns a file names that read some kinds of code file and miss others. */
function partialGlobs(file: string, text: string): string[] {
  const hits: string[] = [];
  const report = (start: number, reads: (kind: string) => boolean) => {
    const missed = CODE_EXTENSIONS.filter((extension) => !reads(extension));
    if (missed.length === 0 || missed.length === CODE_EXTENSIONS.length) return;
    const line = text.slice(0, start).split("\n").length;
    hits.push(
      `${file}:${line} misses .${missed.join(", .")}. Use CODE_FILE or IS_CODE of code-files.ts.`,
    );
  };
  new Visitor({
    NewExpression({ callee, arguments: [pattern], start }) {
      const name = callee.type === "MemberExpression" ? callee.property : callee;
      if (name.type !== "Identifier" || name.name !== "Glob" || !pattern) return;
      let written = "";
      if (pattern.type === "Literal") written = String(pattern.value);
      if (pattern.type === "TemplateLiteral") {
        const parts = pattern.expressions.map((part) =>
          part.type === "Identifier" && part.name === "CODE_FILE" ? CODE_FILE : "x",
        );
        written = pattern.quasis
          .map((quasi, index) => `${quasi.value.cooked}${parts[index] ?? ""}`)
          .join("");
      }
      const last = new Glob(written.slice(written.lastIndexOf("/") + 1));
      report(start, (extension) =>
        [`x.${extension}`, `x.test.${extension}`].some((kind) => last.match(kind)),
      );
    },
    // `/\.tsx?$/` picks files as a glob does. Only its end is read, since a folder
    // may come first, and not `/schema\.ts$/`, which names one file.
    Literal(node) {
      if (!("regex" in node)) return;
      const [, ending] =
        /(?:^|[+*?|(])\\\.((?:\[\w+\]\??|\w\??)+)\$$/u.exec(node.regex.pattern) ?? [];
      if (ending === undefined) return;
      const pattern = new RegExp(`^${ending}$`, "u");
      report(node.start, (extension) => pattern.test(extension));
    },
  }).visit(parseSync(file, text).program);
  return hits;
}

test("a script that reads our code by a glob reads every kind of code file", async () => {
  expect(partialGlobs("a.ts", 'new Glob("src/**/*.{ts,tsx}");')).toHaveLength(1);
  expect(partialGlobs("a.ts", `new Bun.Glob(\`src/\${folder}/*.ts\`);`)).toHaveLength(1);
  expect(partialGlobs("a.ts", `new Glob(\`src/**/\${CODE_FILE}\`);`)).toEqual([]);
  expect(partialGlobs("a.ts", "files.filter((file) => /src.+\\.tsx?$/u.test(file));")).toHaveLength(
    1,
  );
  expect(partialGlobs("a.ts", "/\\.[cm]?[jt]sx?$/u; /\\.d\\.ts$/u; /\\.svg$/u;")).toEqual([]);
  expect(partialGlobs("a.ts", 'new Glob("docs/**/*.md"); new Glob("**");')).toEqual([]);
  const hits: string[] = [];
  const code = new Glob(`**/${CODE_FILE}`);
  for (const file of tracked("scripts/*", "tools/*").filter((name) => code.match(name))) {
    hits.push(...partialGlobs(file, await Bun.file(path.join(root, file)).text()));
  }
  expect(hits).toEqual([]);
});
