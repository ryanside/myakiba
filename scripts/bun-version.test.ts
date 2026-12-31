import { expect, test } from "bun:test";
import path from "node:path";

const root = path.resolve(import.meta.dir, "..");
const { packageManager }: { packageManager: string } = await Bun.file(
  path.join(root, "package.json"),
).json();

async function versionsIn(pattern: string, version: RegExp) {
  const found: { file: string; version: string | undefined }[] = [];
  for await (const file of new Bun.Glob(pattern).scan({ cwd: root, dot: true })) {
    const text = await Bun.file(path.join(root, file)).text();
    for (const match of text.matchAll(version)) found.push({ file, version: match[1] });
  }
  return found;
}

test.each([
  [".github/workflows/*.yml", /uses: oven-sh\/setup-bun@(?:(?!uses:)[^])*?bun-version: (\S+)/g],
  ["{apps,packages}/*/Dockerfile", /^FROM oven\/bun:([\d.]+)/gm],
])("every Bun in %s is the one package.json names", async (pattern, version) => {
  const found = await versionsIn(pattern, version);
  expect(found.length).toBeGreaterThan(1);
  expect(found.filter((pin) => `bun@${pin.version}` !== packageManager)).toEqual([]);
});

test("every setup-bun step names its version", async () => {
  const steps = await versionsIn(".github/workflows/*.yml", /uses: (oven-sh\/setup-bun)@/g);
  const pins = await versionsIn(".github/workflows/*.yml", /^\s+bun-version: (\S+)/gm);
  expect(pins).toHaveLength(steps.length);
});
