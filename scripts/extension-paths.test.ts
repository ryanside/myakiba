import { expect, test } from "bun:test";
import path from "node:path";
import config from "../apps/extension/wxt.config";

const workflow = ".github/workflows/extension.yml";
const { on }: { on: { pull_request: { paths: string[] } } } = Bun.YAML.parse(
  await Bun.file(path.join(import.meta.dir, "..", workflow)).text(),
);

function expandBraces(glob: string): string[] {
  const match = /^(.*)\{([^}]*)\}(.*)$/.exec(glob);
  if (!match) return [glob];
  const [, before = "", names = "", after = ""] = match;
  return names.split(",").map((name) => before + name + after);
}

test("the extension workflow runs on every file that goes into the sources zip", () => {
  const sources = (config.zip?.includeSources ?? []).flatMap(expandBraces);
  expect(sources.length).toBeGreaterThan(0);
  expect(on.pull_request.paths.toSorted()).toEqual([...sources, workflow].toSorted());
});
