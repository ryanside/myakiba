import { existsSync, statSync } from "node:fs";
import path from "node:path";

const AGENTS_PATH = "AGENTS.md";
const RULES_DIR = "docs/rules";
const CODEX_PROJECT_DOC_MAX_BYTES = 32_768;
const TABLE_HEADING = "## Rules";
const HEADER = ["Rule", "Enforced by"];
const LINT_CONFIG = "oxlint.config.ts";
const BASE_TSCONFIG = "packages/config/tsconfig.base.json";
const JUDGMENT = "judgment";
const ENFORCER_LINE = /^(?:- )?Enforced by:/iu;

type Reference =
  | { kind: "file"; path: string }
  | { kind: "directory"; path: string }
  | { kind: "lint rule"; id: string }
  | { kind: "compiler flag"; flag: string }
  | { kind: "script"; name: string };
type Row = { line: number; rule: string; enforcer: string };
type Table = { ok: true; rows: Row[] } | { ok: false; problem: string };
type Loaded<T> = { ok: true; value: T } | { ok: false; reason: string };
type RuleSetting = string | number | [string | number, ...unknown[]];
type LintConfig = {
  default: {
    rules?: Record<string, RuleSetting>;
    overrides?: { files: string[]; rules?: Record<string, RuleSetting> }[];
  };
};
type PackageManifest = { scripts?: Record<string, string> };
type TsConfig = { compilerOptions?: Record<string, string | boolean | string[]> };

const classify = (text: string): Reference | undefined => {
  const script = /^bun run (?<name>[\w:-]+)$/u.exec(text)?.groups?.name;
  if (script) return { kind: "script", name: script };
  if (/^\.?[\w@.-]+(?:\/[\w@.-]+)*\/$/u.test(text)) return { kind: "directory", path: text };
  const isFile =
    /^\.?[\w@.-]+(?:\/[\w@.-]+)*$/u.test(text) &&
    (/\.[a-z]+$/u.test(text) || text.split("/").length > 2);
  if (isFile) return { kind: "file", path: text };
  if (/^(?:[a-z0-9-]+\/)?[a-z0-9]+(?:-[a-z0-9]+)+$/u.test(text))
    return { kind: "lint rule", id: text };
  if (/^[a-z]+(?:[A-Z][a-z]+)+$/u.test(text)) return { kind: "compiler flag", flag: text };
  return undefined;
};

const splitCells = (line: string): string[] => {
  const cells: string[] = [];
  let cell = "";
  let inCode = false;
  for (const char of line.trim()) {
    if (char === "`") inCode = !inCode;
    if (char === "|" && !inCode && !cell.endsWith("\\")) {
      cells.push(cell.trim());
      cell = "";
    } else {
      cell += char;
    }
  }
  cells.push(cell.trim());
  return cells.slice(1, -1);
};

const readTable = (text: string): Table => {
  const lines = text.split("\n");
  const heading = lines.findIndex((line) => line.trim() === TABLE_HEADING);
  if (heading === -1) return { ok: false, problem: `has no "${TABLE_HEADING}" heading.` };
  const start = lines.findIndex(
    (line, index) => index > heading && line.trimStart().startsWith("|"),
  );
  if (start === -1) return { ok: false, problem: `has no table under "${TABLE_HEADING}".` };
  if (splitCells(lines[start] ?? "").join("|") !== HEADER.join("|"))
    return {
      ok: false,
      problem: `line ${start + 1}: the table header must be "| ${HEADER.join(" | ")} |".`,
    };
  const rows: Row[] = [];
  for (let index = start + 2; lines[index]?.trimStart().startsWith("|"); index += 1) {
    const [rule = "", enforcer = "", ...extra] = splitCells(lines[index] ?? "");
    if (extra.length > 0)
      return {
        ok: false,
        problem: `line ${index + 1}: a row has more than ${HEADER.length} cells.`,
      };
    rows.push({ line: index + 1, rule, enforcer });
  }
  if (rows.length === 0) return { ok: false, problem: `has no rows under "${TABLE_HEADING}".` };
  return { ok: true, rows };
};

const importModule = async <T>(file: string): Promise<Loaded<T>> => {
  if (!existsSync(file)) return { ok: false, reason: `${file} does not exist` };
  try {
    const value: T = await import(path.resolve(file));
    return { ok: true, value };
  } catch (error) {
    return { ok: false, reason: `${file} does not load (${String(error)})` };
  }
};

const readJson = async <T>(file: string): Promise<T | undefined> => {
  if (!existsSync(file)) return undefined;
  const value: T = await Bun.file(file).json();
  return value;
};

const isOn = (setting: RuleSetting | undefined) => {
  const level = Array.isArray(setting) ? setting[0] : setting;
  return level !== undefined && level !== "off" && level !== "allow" && level !== 0;
};

const manifest = await readJson<PackageManifest>("package.json");
const scripts = manifest?.scripts ?? {};
const tsconfig = await readJson<TsConfig>(BASE_TSCONFIG);
const compilerOptions = tsconfig?.compilerOptions ?? {};
const lintConfig = await importModule<LintConfig>(LINT_CONFIG);

const lintRuleProblem = async (id: string): Promise<string | undefined> => {
  if (!lintConfig.ok) return `\`${id}\` cannot be checked: ${lintConfig.reason}`;
  const config = lintConfig.value.default;
  const settings = [config.rules, ...(config.overrides ?? []).map((override) => override.rules)];
  return settings.some((rules) => isOn(rules?.[id]))
    ? undefined
    : `\`${id}\` is not turned on in the rules or overrides of ${LINT_CONFIG}`;
};

const problemWith = async (reference: Reference): Promise<string | undefined> => {
  switch (reference.kind) {
    case "file": {
      return existsSync(reference.path) && statSync(reference.path).isFile()
        ? undefined
        : `\`${reference.path}\` is not a file`;
    }
    case "directory": {
      return existsSync(reference.path) && statSync(reference.path).isDirectory()
        ? undefined
        : `\`${reference.path}\` is not a directory`;
    }
    case "script": {
      return Object.hasOwn(scripts, reference.name)
        ? undefined
        : `\`bun run ${reference.name}\` is not a script in package.json`;
    }
    case "compiler flag": {
      return compilerOptions[reference.flag] === true
        ? undefined
        : `\`${reference.flag}\` is not true in ${BASE_TSCONFIG}`;
    }
    case "lint rule": {
      return lintRuleProblem(reference.id);
    }
  }
};

const codeSpans = (text: string) =>
  [...text.matchAll(/`(?<text>[^`]+)`/gu)].map((match) => match.groups?.text ?? "");

const checkProblem = (text: string) => {
  const reference = classify(text);
  return reference
    ? problemWith(reference)
    : `\`${text}\` is not a path, lint rule id, compiler flag or \`bun run <script>\`. End a directory path with /`;
};

const repoPathProblem = (text: string) => {
  const reference = classify(text);
  const [top = "", ...rest] = text.split("/");
  const isRepoPath =
    (reference?.kind === "file" || reference?.kind === "directory") &&
    rest.length > 0 &&
    existsSync(top);
  return isRepoPath ? problemWith(reference) : undefined;
};

// The text under each heading, by the id GitHub gives it: a repeated heading gets -1, -2 and so on.
const sectionsOf = (markdown: string) => {
  const sections = new Map<string, string>();
  const seen = new Map<string, number>();
  for (const part of markdown.split(/^#{1,6} /gmu).slice(1)) {
    const [title = ""] = part.split("\n");
    const id = title
      .trim()
      .toLowerCase()
      .replaceAll(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-");
    const repeats = seen.get(id) ?? 0;
    seen.set(id, repeats + 1);
    sections.set(repeats === 0 ? id : `${id}-${repeats}`, part);
  }
  return sections;
};

const linkProblems = async (from: string, markdown: string): Promise<string[]> => {
  const problems: string[] = [];
  for (const [index, line] of markdown.split("\n").entries()) {
    for (const match of line.replaceAll(/`[^`]*`/gu, "").matchAll(/\]\((?<target>[^)\s]+)\)/gu)) {
      const target = match.groups?.target ?? "";
      if (/^[a-z]+:/u.test(target)) continue;
      const [file = "", heading] = target.split("#");
      const linked = file ? path.join(path.dirname(from), file) : from;
      const label = `${from}:${index + 1}: the link ${target} names no`;
      if (!existsSync(linked)) problems.push(`${label} file.`);
      else if (heading && !sectionsOf(await Bun.file(linked).text()).has(heading))
        problems.push(`${label} heading in ${linked}.`);
    }
  }
  return problems;
};

if (!existsSync(AGENTS_PATH)) {
  console.error(`${AGENTS_PATH} does not exist. Restore it with its rule table.`);
  process.exit(1);
}
const agents = await Bun.file(AGENTS_PATH).text();
const table = readTable(agents);
if (!table.ok) {
  console.error(`${AGENTS_PATH} ${table.problem}`);
  process.exit(1);
}

const failures: string[] = [];
const bytes = Buffer.byteLength(agents);
if (bytes > CODEX_PROJECT_DOC_MAX_BYTES)
  failures.push(
    `${AGENTS_PATH} is ${bytes.toLocaleString("en-US")} bytes, and Codex drops everything after byte ${CODEX_PROJECT_DOC_MAX_BYTES.toLocaleString("en-US")}. Move the detail of its longest rows to a section in ${RULES_DIR}/ and link each row to it.`,
  );
failures.push(...(await linkProblems(AGENTS_PATH, agents)));
let judgmentRows = 0;
let referenceCount = 0;
for (const row of table.rows) {
  const label = `${AGENTS_PATH}:${row.line} "${row.rule.length > 60 ? `${row.rule.slice(0, 57)}...` : row.rule}"`;
  const judgment = row.enforcer.startsWith(JUDGMENT);
  if (judgment) judgmentRows += 1;
  const spans = codeSpans(row.enforcer);
  if (!row.rule) failures.push(`${label} has an empty rule cell.`);
  if (spans.length === 0 && !judgment) {
    failures.push(
      `${label} has no enforcer. Name its check in backticks (a file path, a directory path ending in /, a lint rule id, a compiler flag or \`bun run <script>\`), or start the cell with "${JUDGMENT}".`,
    );
  }
  for (const text of spans) {
    referenceCount += 1;
    const problem = await checkProblem(text);
    if (problem) failures.push(`${label}: ${problem}.`);
  }
  for (const { groups } of row.rule.matchAll(/\]\((?<file>docs\/rules\/[^)#]+)#(?<id>[^)]+)\)/gu)) {
    const file = groups?.file ?? "";
    if (!existsSync(file)) continue;
    const section = sectionsOf(await Bun.file(file).text()).get(groups?.id ?? "");
    const named = new Set(codeSpans(section ?? ""));
    for (const text of section === undefined ? [] : spans.filter((span) => !named.has(span)))
      failures.push(`${label}: its section in ${file} does not name \`${text}\`.`);
  }
}
for (const file of [...new Bun.Glob(`${RULES_DIR}/**/*.md`).scanSync()].toSorted()) {
  const markdown = await Bun.file(file).text();
  failures.push(...(await linkProblems(file, markdown)));
  for (const [index, line] of markdown.split("\n").entries()) {
    const problemOf = ENFORCER_LINE.test(line) ? checkProblem : repoPathProblem;
    for (const text of codeSpans(line)) {
      const problem = await problemOf(text);
      if (problem) failures.push(`${file}:${index + 1}: ${problem}.`);
    }
  }
}

console.log(
  `${AGENTS_PATH}: ${table.rows.length} rules (${judgmentRows} judgment), ${referenceCount} named checks, ${bytes.toLocaleString("en-US")} of ${CODEX_PROJECT_DOC_MAX_BYTES.toLocaleString("en-US")} bytes, ${failures.length} problems.`,
);
if (failures.length > 0) {
  console.error(
    `${failures.join("\n")}\nRestore each named check, or update its row in ${AGENTS_PATH} or its section in ${RULES_DIR}/ to name the check that now enforces the rule.`,
  );
  process.exit(1);
}
