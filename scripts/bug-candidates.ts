// Draws bugs at random from every commit that says it fixes something and changes more than tests
// or docs. The newest fifth of the draw goes to a second file, the holdout, and only counts are
// printed, so running this shows nobody what the holdout holds.
import { $ } from "bun";

const [until, size, openFile, holdoutFile] = process.argv.slice(2);
if (!until) {
  throw new Error("usage: bun scripts/bug-candidates.ts <revision> [size open-file holdout-file]");
}

const SEED = "myakiba-bug-replay-1";
const NOT_SHIPPED =
  /(?:^|\/)(?:test|e2e|docs|__tests__)\/|\.(?:test|type-test|bench)\.[cm]?[jt]sx?$|\.mdx?$|(?:^|\/)(?:bun\.lock|replays\.json|budget\.json|knip-budget\.json|slow-files\.json|test\.env)$/;
const SAYS_FIX =
  /^(?:fix|revert|hotfix|bugfix)\b|\b(?:hotfix|regression|regressed)\b|^(?:Fix|Revert)\s/;

const log = await $`git log --no-merges --format=%x00%H%x09%cI%x09%s --name-only ${until}`
  .quiet()
  .text();
const commits = log
  .split("\0")
  .filter(Boolean)
  .map((entry) => {
    const [head = "", ...files] = entry.split("\n").filter(Boolean);
    const [sha = "", date = "", subject = ""] = head.split("\t");
    return { sha, date, subject, shipped: files.filter((file) => !NOT_SHIPPED.test(file)) };
  });
const fixes = commits.filter(({ subject }) => SAYS_FIX.test(subject));
const candidates = fixes
  .filter(({ shipped }) => shipped.length > 0)
  .toSorted((a, b) => (Bun.hash(SEED + a.sha) < Bun.hash(SEED + b.sha) ? -1 : 1));

console.log(`${commits.length} commits, ${fixes.length} say they fix something`);
console.log(`${candidates.length} of those change more than tests or docs`);
if (size && openFile && holdoutFile) {
  const drawn = candidates.slice(0, Number(size));
  const newestFirst = drawn.toSorted((a, b) => Date.parse(b.date) - Date.parse(a.date));
  const holdout = new Set(newestFirst.slice(0, Math.round(drawn.length / 5)));
  const write = (file: string, bugs: typeof drawn) =>
    Bun.write(file, bugs.map((c) => `${[c.sha, c.date, c.subject].join("\t")}\n`).join(""));
  await write(
    holdoutFile,
    drawn.filter((bug) => holdout.has(bug)),
  );
  await write(
    openFile,
    drawn.filter((bug) => !holdout.has(bug)),
  );
  console.log(`${drawn.length} drawn, ${holdout.size} of them held out`);
}
