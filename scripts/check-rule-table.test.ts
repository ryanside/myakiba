import { afterEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { $ } from "bun";

const repoRoot = path.resolve(import.meta.dir, "..");
const CHECKER = path.join(repoRoot, "scripts/check-rule-table.ts");
const HEADER = "## Rules\n\n| Rule | Enforced by |\n| --- | --- |\n";
const ROWS = [
  "| Keep the plugin file. | `tools/plugin.mjs` |",
  "| Do not trim ISO strings. | `local/no-iso-slice` |",
  "| Restrict JSON.parse. | `no-restricted-properties` with a budget |",
  "| Index access can be undefined. | `noUncheckedIndexedAccess` |",
  "| Run the knip budget. | `bun run knip` |",
  "| Siblings change together. | judgment, no check proven |",
];

type Run = { exitCode: number; output: string };

const fixtures: string[] = [];
afterEach(async () => {
  await Promise.all(fixtures.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function fixture() {
  const dir = await mkdtemp(path.join(tmpdir(), "rule-table-"));
  fixtures.push(dir);
  const write = (file: string, text: string) => Bun.write(path.join(dir, file), text);
  const writeTable = (rows: string[], header = HEADER) =>
    write("AGENTS.md", `# Agent instructions\n\n${header}${rows.join("\n")}\n`);
  const writeLintConfig = (
    rules: Record<string, string>,
    overrides: { files: string[]; rules: Record<string, string | string[]> }[] = [],
  ) => write("oxlint.config.ts", `export default ${JSON.stringify({ rules, overrides })};\n`);
  const run = async (): Promise<Run> => {
    const result = await $`bun ${CHECKER}`.cwd(dir).nothrow().quiet();
    return { exitCode: result.exitCode, output: `${result.stdout}${result.stderr}` };
  };

  await write(
    "tools/plugin.mjs",
    'export default { rules: { "no-iso-slice": { create: () => ({}) } } };\n',
  );
  await writeLintConfig({ "local/no-iso-slice": "warn", "no-restricted-properties": "warn" });
  await write(
    "packages/config/tsconfig.base.json",
    `${JSON.stringify({ compilerOptions: { noUncheckedIndexedAccess: true } })}\n`,
  );
  await write("package.json", `${JSON.stringify({ scripts: { knip: "knip" } })}\n`);
  await writeTable(ROWS);
  return { dir, write, writeTable, writeLintConfig, run };
}

const passes = async (result: Promise<Run>) => {
  const { exitCode, output } = await result;
  expect(exitCode, output).toBe(0);
  return output;
};

const fails = async (result: Promise<Run>, ...reasons: string[]) => {
  const { exitCode, output } = await result;
  expect(exitCode, output).toBe(1);
  for (const reason of reasons) expect(output).toContain(reason);
};

describe("scripts/check-rule-table.ts", () => {
  test("passes when every row names a check that exists or says judgment", async () => {
    const repo = await fixture();
    expect(await passes(repo.run())).toContain("6 rules (1 judgment), 5 named checks");
  });

  test("fails a deleted enforcer file and names its row", async () => {
    const repo = await fixture();
    await rm(path.join(repo.dir, "tools/plugin.mjs"));
    await fails(
      repo.run(),
      'AGENTS.md:7 "Keep the plugin file.": `tools/plugin.mjs` is not a file.',
    );
  });

  test("fails a row whose enforcer cell has only prose", async () => {
    const repo = await fixture();
    await repo.writeTable([...ROWS, "| A new rule. | the review gate |"]);
    await fails(repo.run(), 'AGENTS.md:13 "A new rule." has no enforcer.');
  });

  test("checks the named checks of a judgment row", async () => {
    const repo = await fixture();
    await repo.writeTable([...ROWS, "| Test first. | judgment, plus `scripts/replay.ts` |"]);
    await fails(repo.run(), 'AGENTS.md:13 "Test first.": `scripts/replay.ts` is not a file.');
  });

  test("fails a lint rule that the config turns off or never names", async () => {
    const repo = await fixture();
    await repo.writeLintConfig({ "local/no-iso-slice": "off" });
    await fails(
      repo.run(),
      "`local/no-iso-slice` is not turned on in the rules or overrides of oxlint.config.ts.",
      "`no-restricted-properties` is not turned on in the rules or overrides of oxlint.config.ts.",
    );
  });

  test("counts a lint rule that only an override turns on", async () => {
    const repo = await fixture();
    await repo.writeLintConfig({ "local/no-iso-slice": "off" }, [
      { files: ["apps/web/**"], rules: { "local/no-iso-slice": "warn" } },
      { files: ["apps/server/**"], rules: { "no-restricted-properties": ["error"] } },
    ]);
    await passes(repo.run());
  });

  test("fails a lint rule that the top level and every override turn off", async () => {
    const repo = await fixture();
    await repo.writeLintConfig(
      { "local/no-iso-slice": "warn", "no-restricted-properties": "off" },
      [
        { files: ["apps/web/**"], rules: { "no-restricted-properties": "off" } },
        { files: ["apps/server/**"], rules: { eqeqeq: "warn" } },
      ],
    );
    await fails(
      repo.run(),
      'AGENTS.md:9 "Restrict JSON.parse.": `no-restricted-properties` is not turned on in the rules or overrides of oxlint.config.ts.',
    );
  });

  test("accepts a directory that exists and fails one that does not", async () => {
    const repo = await fixture();
    await repo.write("apps/web/src/data/catalog.ts", "export {};\n");
    await repo.writeTable([...ROWS, "| Hooks live in data. | `apps/web/src/data/` and `tools/` |"]);
    await passes(repo.run());
    await rm(path.join(repo.dir, "apps/web/src/data"), { recursive: true });
    await rm(path.join(repo.dir, "tools"), { recursive: true });
    await fails(
      repo.run(),
      'AGENTS.md:13 "Hooks live in data.": `apps/web/src/data/` is not a directory.',
      'AGENTS.md:13 "Hooks live in data.": `tools/` is not a directory.',
    );
  });

  test("fails a directory enforcer that is a file", async () => {
    const repo = await fixture();
    await repo.write("apps/web/src/data", "not a directory\n");
    await repo.writeTable([...ROWS, "| Hooks live in data. | `apps/web/src/data/` |"]);
    await fails(repo.run(), "`apps/web/src/data/` is not a directory.");
  });

  test("fails a file enforcer that a directory replaced", async () => {
    const repo = await fixture();
    const named = "apps/server/src/boundary/private-api.test.ts";
    await repo.write(named, "export {};\n");
    await repo.writeTable([...ROWS, `| Every route needs a session. | \`${named}\` |`]);
    await passes(repo.run());
    await rm(path.join(repo.dir, named));
    await mkdir(path.join(repo.dir, named));
    await fails(
      repo.run(),
      `AGENTS.md:13 "Every route needs a session.": \`${named}\` is not a file.`,
    );
  });

  test("reads a path without an extension or trailing slash as a file", async () => {
    const repo = await fixture();
    await repo.write("apps/server/Dockerfile", "FROM scratch\n");
    await repo.write("apps/web/src/data/catalog.ts", "export {};\n");
    await repo.writeTable([
      ...ROWS,
      "| The image builds. | `apps/server/Dockerfile` |",
      "| Hooks live in data. | `apps/web/src/data` |",
    ]);
    await fails(repo.run(), "`apps/web/src/data` is not a file.");
  });

  test("fails a lint rule when the lint config is missing", async () => {
    const repo = await fixture();
    await rm(path.join(repo.dir, "oxlint.config.ts"));
    await fails(
      repo.run(),
      "`no-restricted-properties` cannot be checked: oxlint.config.ts does not exist.",
    );
  });

  test("fails a compiler flag the base tsconfig does not turn on", async () => {
    const repo = await fixture();
    await repo.write(
      "packages/config/tsconfig.base.json",
      `${JSON.stringify({ compilerOptions: { noUncheckedIndexedAccess: false } })}\n`,
    );
    await fails(
      repo.run(),
      "`noUncheckedIndexedAccess` is not true in packages/config/tsconfig.base.json.",
    );
  });

  test("fails a package script that does not exist", async () => {
    const repo = await fixture();
    await repo.write("package.json", `${JSON.stringify({ scripts: {} })}\n`);
    await fails(repo.run(), "`bun run knip` is not a script in package.json.");
  });

  test("fails a named check it cannot classify", async () => {
    const repo = await fixture();
    await repo.writeTable([...ROWS, "| Routers live here. | `routers/*/index.ts` |"]);
    await fails(repo.run(), "`routers/*/index.ts` is not a path, lint rule id");
  });

  test("keeps a pipe inside a code span in its cell", async () => {
    const repo = await fixture();
    await repo.writeTable([...ROWS, "| Write `a | b` here. | `tools/plugin.mjs` |"]);
    await passes(repo.run());
  });

  test("fails a row with an extra cell", async () => {
    const repo = await fixture();
    await repo.writeTable([...ROWS, "| A rule. | `tools/plugin.mjs` | extra |"]);
    await fails(repo.run(), "line 13: a row has more than 2 cells.");
  });

  test("fails without the rule table", async () => {
    const repo = await fixture();
    await repo.writeTable([], "## Other\n\n");
    await fails(repo.run(), 'AGENTS.md has no "## Rules" heading.');
    await repo.writeTable([], "## Rules\n\nNo table.\n");
    await fails(repo.run(), 'AGENTS.md has no table under "## Rules".');
    await repo.writeTable(ROWS, "## Rules\n\n| Rule | Check |\n| --- | --- |\n");
    await fails(repo.run(), 'the table header must be "| Rule | Enforced by |"');
    await repo.writeTable([], HEADER);
    await fails(repo.run(), 'AGENTS.md has no rows under "## Rules".');
    await rm(path.join(repo.dir, "AGENTS.md"));
    await fails(repo.run(), "AGENTS.md does not exist.");
  });

  test("fails above the 32,768 bytes Codex reads and says where detail goes", async () => {
    const repo = await fixture();
    const start = `# Agent instructions\n\n${HEADER}${ROWS.join("\n")}\n\n`;
    // An é is two bytes, so a count of characters would pass the longer file.
    const fill = "é".repeat((32_768 - Buffer.byteLength(start)) / 2 - 1);
    const pad = "x".repeat(32_768 - Buffer.byteLength(start + fill));
    await repo.write("AGENTS.md", start + fill + pad);
    await passes(repo.run());
    await repo.write("AGENTS.md", `${start}${fill}${pad}x`);
    await fails(
      repo.run(),
      "AGENTS.md is 32,769 bytes, and Codex drops everything after byte 32,768. Move the detail of its longest rows to a section in docs/rules/ and link each row to it.",
    );
  });

  test("fails a row that links to a missing file or heading", async () => {
    const repo = await fixture();
    await repo.write(
      "docs/rules/orders.md",
      "# Orders\n\n## The `today` date, and Paid\n\nText.\n\n## Locks\n\n## Locks\n",
    );
    const link = (target: string) => `| Orders. [Read first](${target}) | judgment |`;
    await repo.writeTable([
      ...ROWS,
      link("docs/rules/orders.md"),
      link("docs/rules/orders.md#the-today-date-and-paid"),
      link("docs/rules/orders.md#locks-1"),
      link("https://example.com/gone.md#nothing"),
    ]);
    await passes(repo.run());
    await repo.writeTable([
      ...ROWS,
      link("docs/rules/gone.md#locks"),
      link("docs/rules/orders.md#lock"),
      "| Text. | judgment, see [the list](docs/rules/orders.md#list) |",
    ]);
    await fails(
      repo.run(),
      "AGENTS.md:13: the link docs/rules/gone.md#locks names no file.",
      "AGENTS.md:14: the link docs/rules/orders.md#lock names no heading in docs/rules/orders.md.",
      "AGENTS.md:15: the link docs/rules/orders.md#list names no heading in docs/rules/orders.md.",
    );
  });

  test("fails a row that names a check its section does not", async () => {
    const repo = await fixture();
    await repo.writeTable([
      "| Lock in order. [Read first](docs/rules/orders.md#locks) | `tools/plugin.mjs`, `bun run knip` |",
    ]);
    const section = (enforcer: string) =>
      repo.write("docs/rules/orders.md", `# Orders\n\n## Locks\n\n${enforcer}\n\n## Dates\n`);
    await section("Enforced by: `tools/plugin.mjs` and `bun run knip`.");
    await passes(repo.run());
    await section("Enforced by: `tools/plugin.mjs`.");
    await fails(repo.run(), "its section in docs/rules/orders.md does not name `bun run knip`.");
  });

  test("resolves a link in docs/rules/ from its own file", async () => {
    const repo = await fixture();
    await repo.write("docs/rules/trash.md", "# Trash\n");
    await repo.write("docs/rules/orders.md", "# Orders\n\n[Trash](trash.md#trash)\n");
    await passes(repo.run());
    await repo.write("docs/rules/orders.md", "# Orders\n\n[Trash](trash.md#locks)\n");
    await fails(
      repo.run(),
      "docs/rules/orders.md:3: the link trash.md#locks names no heading in docs/rules/trash.md.",
    );
  });

  test('fails a check that an "Enforced by:" line in docs/rules/ names and nothing provides', async () => {
    const repo = await fixture();
    const section = (enforcer: string) =>
      repo.write("docs/rules/orders.md", `# Orders\n\n## Locks\n\nEnforced by: ${enforcer}\n`);
    await section("`tools/plugin.mjs`, `local/no-iso-slice`, `bun run knip` and `tools/`.");
    await passes(repo.run());
    await section("`tools/gone.mjs`, `local/no-gone`, `bun run gone` and `routers/*/index.ts`.");
    await fails(
      repo.run(),
      "docs/rules/orders.md:5: `tools/gone.mjs` is not a file.",
      "docs/rules/orders.md:5: `local/no-gone` is not turned on",
      "docs/rules/orders.md:5: `bun run gone` is not a script in package.json.",
      "docs/rules/orders.md:5: `routers/*/index.ts` is not a path, lint rule id",
    );
    await repo.write("docs/rules/orders.md", "# Orders\n\n- enforced By: `local/no-gone`.\n");
    await fails(repo.run(), "docs/rules/orders.md:3: `local/no-gone` is not turned on");
  });

  test("fails a repo path anywhere in docs/rules/ that does not exist, and leaves other code alone", async () => {
    const repo = await fixture();
    await repo.write(
      "docs/rules/web.md",
      "# Web\n\nCall `Result.ok(value)` in `routes/__root.tsx` with `scroll-fade` and `@icons/core/PackageIcon`.\n",
    );
    await passes(repo.run());
    await repo.write("docs/rules/web.md", "# Web\n\nThe test is `tools/gone.test.ts`.\n");
    await fails(repo.run(), "docs/rules/web.md:3: `tools/gone.test.ts` is not a file.");
  });
});
