type TestReplayEntry = {
  fix: string;
  base?: string;
  bug: string;
  test: string;
  fixed: string[];
  testAt?: string;
  headTestNames?: string[];
  renamedHeadCoverage?: { test: string; fixed: string[]; reason: string }[];
  reason?: string;
};

export type TestReplay = Omit<TestReplayEntry, "base" | "testAt" | "headTestNames"> & {
  base: string;
} & ({ testAt: string; headTestNames: string[] } | { testAt?: never; headTestNames?: never });

function parseTestReplay(
  { base, testAt, headTestNames, ...entry }: TestReplayEntry,
  index: number,
): TestReplay {
  const invalid = (message: string) => new Error(`scripts/replays.json test[${index}]: ${message}`);
  if (headTestNames !== undefined && testAt === undefined) {
    throw invalid("headTestNames requires testAt");
  }
  if (
    headTestNames !== undefined &&
    (!Array.isArray(headTestNames) || headTestNames.length === 0)
  ) {
    throw invalid("headTestNames must not be empty and must be a list of test names");
  }
  const parent = entry.fix === "WORKTREE" ? base : `${entry.fix}^`;
  if (!parent) {
    throw invalid("a WORKTREE replay needs a base revision");
  }
  const replay = { ...entry, base: parent };
  return testAt === undefined
    ? replay
    : { ...replay, testAt, headTestNames: headTestNames ?? replay.fixed };
}

export function parseReplays({ test }: { test: TestReplayEntry[] }) {
  return { test: test.map(parseTestReplay) };
}
