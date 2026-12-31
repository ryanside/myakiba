import { expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const POSITION = /lib\.[a-z0-9.]+\.d\.ts:\d+:\d+/g;
const DECLARED = /^(?:declare )?(?:var|const|let|function|interface|type|class) (\w+)/gm;

async function run(command: string[]) {
  const child = Bun.spawn(command, { cwd: root, stdout: "pipe", stderr: "pipe" });
  const [stdout, stderr] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
  ]);
  return Bun.stripANSI(stdout + stderr);
}

test("Bun and the installed TypeScript know the same built-in types", async () => {
  const tsc = path.join(root, "node_modules/.bin/tsc");
  const project = await mkdtemp(path.join(tmpdir(), "type-libraries-"));
  try {
    const compilerOptions = {
      lib: ["ESNext", "DOM", "DOM.Iterable", "DOM.AsyncIterable"],
      types: [],
      noEmit: true,
    };
    await Bun.write(
      path.join(project, "tsconfig.json"),
      JSON.stringify({ compilerOptions, files: ["clash.ts"] }),
    );
    await Bun.write(path.join(project, "clash.ts"), "");
    const listed = await run([tsc, "-p", project, "--listFiles"]);
    const files = listed.split("\n").filter((file) => /\/lib\.[^/]+\.d\.ts$/.test(file));
    const names = new Set<string>();
    for (const file of files) {
      const text = await Bun.file(file).text();
      for (const [, name = ""] of text.matchAll(DECLARED)) names.add(name);
    }
    expect(names.size).toBeGreaterThan(2000);

    // Declaring each name again makes both checkers print where their own library declares it.
    const clashes = [...names].map((name) => `declare enum ${name} { clash }`);
    await Bun.write(path.join(project, "clash.ts"), clashes.join("\n"));
    const positions = async (command: string[]) => {
      const output = await run([...command, "-p", project, "--pretty"]);
      return new Set(output.match(POSITION));
    };
    const [bun, typescript] = await Promise.all([
      positions([process.execPath, "check", "--no-script", "--all"]),
      positions([tsc]),
    ]);
    expect(typescript.size).toBeGreaterThan(2000);
    const different = [...bun.symmetricDifference(typescript)];
    expect(
      different.slice(0, 5),
      "bun check and TypeScript have different built-in types, so CI and editors would disagree. Move the typescript version in package.json to the one this Bun is built on.",
    ).toEqual([]);
  } finally {
    await rm(project, { recursive: true, force: true });
  }
}, 30_000);
