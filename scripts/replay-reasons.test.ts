import { expect, test } from "bun:test";
import path from "node:path";
import { parseReplays } from "./replay-config";

test("pinned replay harnesses and head coverage explain their historical revisions", async () => {
  const { test: replays } = parseReplays(
    await Bun.file(path.join(import.meta.dir, "replays.json")).json(),
  );
  const missing = replays.flatMap((entry) => [
    ...(entry.testAt && !entry.reason?.trim()
      ? [`${entry.fix} ${entry.test}: harness reason`]
      : []),
    ...(entry.reason && entry.renamedHeadCoverage?.some((group) => group.reason === entry.reason)
      ? [`${entry.fix} ${entry.test}: duplicate reason`]
      : []),
    ...(entry.renamedHeadCoverage ?? [])
      .filter((group) => !group.reason?.trim())
      .map((group) => `${entry.fix} ${group.test}: head reason`),
  ]);
  expect(missing).toEqual([]);
});
