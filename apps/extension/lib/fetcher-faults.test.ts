import { afterEach, beforeEach, expect, spyOn, test } from "bun:test";
import type { Mock } from "bun:test";
import {
  CHALLENGE_PAGE,
  ORIGINS,
  advance,
  fakeClock,
  fakeExtension,
  itemPage,
  page,
} from "../test/fake-browser";
import type { BrowserCall, FakeClock, FakeExtension } from "../test/fake-browser";
import type { PageRequest } from "./collect";

const LOAD_MS = 200;
const HALT_OVER_MS = 1_000_000;

type Run = ReturnType<FakeExtension["run"]>;
type Site = {
  readonly ids: readonly number[];
  readonly answer: (request: PageRequest) => ReturnType<typeof page>;
  /** What the collector does while the run goes on. */
  readonly meanwhile?: (extension: FakeExtension, run: Run) => void;
};

const limited = (retryAfter: string) =>
  page("<html><title>Too many</title></html>", { status: 429, retryAfter });

function challenged(): Site {
  let solved = false;
  return {
    ids: [7, 1],
    answer: ({ mfcItemId, mode }) =>
      mfcItemId === 7 && !(solved && mode === "document")
        ? page(CHALLENGE_PAGE, { status: 403, cfMitigated: "challenge" })
        : page(itemPage(mfcItemId)),
    meanwhile(extension) {
      const shown = extension.tabs.find(`${ORIGINS.mfc}/item/7`);
      if (solved || shown === undefined || !extension.tabs.shownByExtension.includes(shown)) return;
      solved = true;
      extension.tabs.navigate(shown, { title: "Item 7", loadMs: LOAD_MS });
    },
  };
}

const SITES = {
  "pages and both kinds of picture": () => ({
    ids: [1, 2, 3],
    answer: ({ mfcItemId }) =>
      page(itemPage(mfcItemId, ([null, "public", "gated"] as const)[mfcItemId - 1])),
  }),
  "one rate limit": () => {
    let limits = 1;
    return {
      ids: [1, 2],
      answer: ({ mfcItemId }) =>
        mfcItemId === 2 && limits-- > 0 ? limited("5") : page(itemPage(mfcItemId)),
    };
  },
  "a halt": () => ({
    ids: [1, 2],
    answer: ({ mfcItemId }) => (mfcItemId === 2 ? limited("400") : page(itemPage(mfcItemId))),
  }),
  "a halt sent with a challenge": () => ({
    ids: [1, 2],
    answer: ({ mfcItemId }) =>
      mfcItemId === 2
        ? page(CHALLENGE_PAGE, { status: 403, cfMitigated: "challenge", retryAfter: "400" })
        : page(itemPage(mfcItemId)),
  }),
  "a challenge the collector solves": challenged,
} satisfies Record<string, () => Site>;

type Fault = { readonly at: number; readonly lasts: boolean; readonly on: readonly BrowserCall[] };

const EVERY_CALL: readonly BrowserCall[] = ["storage", "tabs", "network"];
const FAULTS: readonly Omit<Fault, "at">[] = [
  { on: EVERY_CALL, lasts: false },
  { on: EVERY_CALL, lasts: true },
  { on: ["storage"], lasts: true },
  { on: ["network"], lasts: true },
];

async function untilDone(clock: FakeClock, runs: readonly Run[], meanwhile: () => void) {
  try {
    await clock.runUntil(() => {
      meanwhile();
      return runs.every((run) => run.done());
    });
  } catch {
    // The run waits for something that never comes, which the unanswered ids below show.
  }
}

function unanswered(run: Run, ids: readonly number[]): string[] {
  const answered = run.items().map(({ mfcItemId }): number => mfcItemId);
  const complete = run.done() && Bun.deepEquals(answered.toSorted(), ids.toSorted());
  if (complete) return [];
  return [
    `a run of [${ids}] ${run.done() ? "ended" : "never ended"} with answers for [${answered}]`,
  ];
}

async function play(site: Site, ids: readonly number[], { at, lasts, on }: Fault) {
  let calls = 0;
  const clock = fakeClock();
  const extension = fakeExtension({
    clock,
    navigationMs: () => LOAD_MS,
    pages: site.answer,
    fails: (kind) => {
      if (!on.includes(kind)) return false;
      calls += 1;
      return lasts ? calls >= at : calls === at;
    },
  });
  const opened = new Set(extension.tabs.ids());
  const runs = [extension.run(ids), extension.run(ids.slice(-1))] as const;
  await untilDone(clock, runs, () => {
    for (const run of runs) site.meanwhile?.(extension, run);
  });
  const reached = calls >= at;
  // Read before the later run, which would start a stopped queue again.
  const problems = [...unanswered(runs[0], ids), ...unanswered(runs[1], ids.slice(-1))];
  await advance(clock, HALT_OVER_MS);
  const later = extension.run([9]);
  await untilDone(clock, [later], () => {});
  problems.push(...unanswered(later, [9]));
  await advance(clock, 1000);

  const left = extension.tabs
    .ids()
    .filter((id) => !opened.has(id) && !extension.tabs.shownByExtension.includes(id));
  // Nothing can close a tab while the browser refuses every call.
  const canClose = !(lasts && on.includes("tabs"));
  if (canClose && left.length > 0) problems.push(`tabs ${left} stay open`);
  return { reached, problems };
}

const logs: Mock<typeof console.warn>[] = [];

beforeEach(() => {
  for (const level of ["warn", "error"] as const) {
    logs.push(spyOn(console, level).mockImplementation(() => {}));
  }
});

afterEach(() => {
  for (const log of logs.splice(0)) log.mockRestore();
});

// An item with nothing queued behind it can end the queue in other ways than one in the middle.
const CASES = Object.entries(SITES).flatMap(([name, site]) => {
  const { ids } = site();
  return [ids, ids.toReversed()].map((order) => [name, order, site] as const);
});

test.each(CASES)(
  "whichever storage, tab or network call fails, every run ends with an answer for each id and leaves no tab open: %s, items %j",
  async (_name, ids, site) => {
    const problems: string[] = [];
    for (const fault of FAULTS) {
      for (let at = 1; ; at++) {
        const outcome = await play(site(), ids, { ...fault, at });
        if (!outcome.reached) break;
        const which = `${fault.on.join("/")} call ${at}${fault.lasts ? " and all after it" : ""}`;
        problems.push(...outcome.problems.map((problem) => `${which} failed: ${problem}`));
      }
    }
    expect(problems).toEqual([]);
  },
);
