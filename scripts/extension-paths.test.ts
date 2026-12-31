import { expect, test } from "bun:test";
import path from "node:path";
import config from "../apps/extension/wxt.config";

const workflow = ".github/workflows/ci.yml";
type Job = {
  name?: string;
  needs?: string[];
  steps?: { id?: string; env?: { ZIPPED?: string } }[];
};
const { jobs }: { jobs: Record<string, Job> } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "..", workflow)).text(),
);
const zipped = jobs["extension-sources"]?.steps?.find(({ id }) => id === "changed")?.env?.ZIPPED;

function expandBraces(glob: string): string[] {
  const match = /^(.*)\{([^}]*)\}(.*)$/.exec(glob);
  if (!match) return [glob];
  const [, before = "", names = "", after = ""] = match;
  return names.split(",").map((name) => before + name + after);
}

test("CI rebuilds the extension for every file that goes into the sources zip", () => {
  const sources = (config.zip?.includeSources ?? []).flatMap(expandBraces);
  expect(sources.length).toBeGreaterThan(0);
  expect(zipped?.trim().split("\n").toSorted()).toEqual([...sources, workflow].toSorted());
});

test("a failed rebuild fails the Validate check", () => {
  const gate = Object.values(jobs).find(({ name }) => name === "Validate");
  expect(gate?.needs).toContain("extension-sources");
});
