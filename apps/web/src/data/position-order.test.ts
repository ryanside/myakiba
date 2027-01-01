import { afterEach, beforeEach, describe, expect, jest, spyOn, test } from "bun:test";
import { cleanup, renderHook } from "@testing-library/react";
import {
  hashKey,
  infiniteQueryOptions,
  InfiniteQueryObserver,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import type { InfiniteData } from "@tanstack/react-query";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { Result } from "better-result";
import { createElement } from "react";
import type { ReactNode } from "react";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { stopFakeTime } from "../../test/fake-time";
import { offsetAfterLoaded } from "./client";
import { positionOrderCommand, usePositionOrderMutation } from "./position-order";

beforeEach(() => {
  jest.useFakeTimers();
});
afterEach(() => {
  stopFakeTime();
});

type Page = { items: { id: string }[]; totalCount: number; limit: number; offset: number };
type Pages = InfiniteData<Page, number>;
type Outcome = "saved" | "failed";

const LIST_KEY = ["wishlist", "items", { releaseStatus: "all" }] as const;
const OTHER_KEY = ["wishlist", "items", { releaseStatus: "upcoming" }] as const;

const tick = () =>
  new Promise<void>((resolve) => {
    jest.advanceTimersByTime(1);
    setImmediate(resolve);
  });
async function settle() {
  for (let round = 0; round < 6; round += 1) await tick();
}

function moved(ids: readonly string[], { movedIds, anchorId, placement }: PositionOrderInput) {
  const movedRows = ids.filter((id) => movedIds.includes(id));
  const remaining = ids.filter((id) => !movedIds.includes(id));
  const anchorAt = anchorId === null ? 0 : remaining.indexOf(anchorId);
  if (movedRows.length !== movedIds.length || anchorAt === -1) return [...ids];
  const end = placement === "before" ? 0 : remaining.length;
  const at = anchorId === null ? end : anchorAt + (placement === "after" ? 1 : 0);
  return [...remaining.slice(0, at), ...movedRows, ...remaining.slice(at)];
}

const before = (id: string, anchorId: string): PositionOrderInput => ({
  movedIds: [id],
  anchorId,
  placement: "before",
});
const after = (id: string, anchorId: string): PositionOrderInput => ({
  movedIds: [id],
  anchorId,
  placement: "after",
});

function reorderWorld(ids: readonly string[], pageSize: number) {
  let order = [...ids];
  const world = {
    holdList: false,
    holdOther: false,
    commitOnArrival: false,
    listAnswersAtOnce: false,
    heldList: [] as (() => void)[],
    heldOther: [] as (() => void)[],
    saves: [] as { intent: PositionOrderInput; finish: (outcome: Outcome) => void }[],
    listRequests: [] as number[],
  };
  const queryClient = new QueryClient();
  const listOptions = infiniteQueryOptions({
    queryKey: LIST_KEY,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: offsetAfterLoaded,
    queryFn: async ({ pageParam }): Promise<Page> => {
      world.listRequests.push(pageParam);
      const answer = {
        items: order.slice(pageParam, pageParam + pageSize).map((id) => ({ id })),
        totalCount: order.length,
        limit: pageSize,
        offset: pageParam,
      };
      if (world.holdList)
        await new Promise<void>((resolve) => {
          world.heldList.push(resolve);
        });
      else if (!world.listAnswersAtOnce) await tick();
      return answer;
    },
  });
  const open = () => {
    const observer = new InfiniteQueryObserver(queryClient, listOptions);
    return { observer, leave: observer.subscribe(() => {}) };
  };
  let screen = open();
  const stopOther = new InfiniteQueryObserver(queryClient, {
    queryKey: OTHER_KEY,
    initialPageParam: 0,
    getNextPageParam: () => {},
    queryFn: async () => {
      if (world.holdOther)
        await new Promise<void>((resolve) => {
          world.heldOther.push(resolve);
        });
      return { items: [], totalCount: 0, limit: pageSize, offset: 0 };
    },
  }).subscribe(() => {});

  const command = positionOrderCommand({
    family: "wishlist",
    queryKey: LIST_KEY,
    additionalInvalidations: [{ queryKey: OTHER_KEY, exact: true }],
    persist: async (intent) => {
      if (world.commitOnArrival) order = moved(order, intent);
      const outcome = await new Promise<Outcome>((resolve) => {
        world.saves.push({ intent, finish: resolve });
      });
      if (outcome === "failed")
        return Result.err(
          new ApiServerError({ status: 500, body: null, message: "The server refused the move." }),
        );
      if (!world.commitOnArrival) order = moved(order, intent);
      return Result.ok(null);
    },
    failureTitle: "Failed to save order",
  });
  const writer = renderHook(() => usePositionOrderMutation(command), {
    wrapper: ({ children }: { readonly children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  }).result;

  return {
    world,
    queryClient,
    server: () => [...order],
    setServer: (next: readonly string[]) => {
      order = [...next];
    },
    shown: () =>
      queryClient
        .getQueryData<Pages>(LIST_KEY)
        ?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? [],
    cached: () => queryClient.getQueryData<Pages>(LIST_KEY),
    move: (intent: PositionOrderInput) => writer.current.move(intent),
    finish: (index: number, outcome: Outcome) => world.saves[index]?.finish(outcome),
    refetch: () => screen.observer.refetch({ cancelRefetch: false }),
    loadMore: () => screen.observer.fetchNextPage(),
    hasNextPage: () => screen.observer.getCurrentResult().hasNextPage,
    releaseList: () => world.heldList.shift()?.(),
    leave: () => screen.leave(),
    reopen: () => {
      screen = open();
    },
    stop: () => {
      screen.leave();
      stopOther();
    },
  };
}

describe("position order moves", () => {
  test("a page load that lands after a move failed off screen does not bring the move back", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e", "f"], 3);
    await settle();
    const saving = list.move(before("c", "a"));
    await settle();
    list.world.holdList = true;
    void list.loadMore();
    await settle();

    list.leave();
    list.finish(0, "failed");
    await saving;
    await settle();
    list.world.holdList = false;
    list.releaseList();
    await settle();
    const requestsBeforeReturn = list.world.listRequests.length;
    list.reopen();
    await settle();

    expect({
      shown: list.shown(),
      refetchedOnReturn: list.world.listRequests.length > requestsBeforeReturn,
    }).toEqual({ shown: ["a", "b", "c"], refetchedOnReturn: true });
    list.stop();
  });

  test("a refetch that read before a move saved, and lands after the list was left, does not stay as the saved order", async () => {
    const list = reorderWorld(["a", "b", "c"], 3);
    await settle();
    const saving = list.move(before("c", "a"));
    await settle();
    list.world.holdList = true;
    void list.refetch();
    await settle();

    list.leave();
    list.finish(0, "saved");
    await saving;
    await settle();
    list.world.holdList = false;
    list.releaseList();
    await settle();
    list.reopen();
    await settle();

    expect({ shown: list.shown(), server: list.server() }).toEqual({
      shown: ["c", "a", "b"],
      server: ["c", "a", "b"],
    });
    list.stop();
  });

  test("a refetch torn across a save shows every row once while another move saves", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e", "f"], 3);
    await settle();
    void list.loadMore();
    await settle();
    const savingA = list.move(before("f", "a"));
    await settle();
    const savingB = list.move(before("c", "b"));
    await settle();
    expect(list.shown()).toEqual(["f", "a", "c", "b", "d", "e"]);

    list.world.holdList = true;
    void list.refetch();
    await settle();
    list.finish(0, "saved");
    await savingA;
    await settle();
    list.releaseList();
    await settle();
    list.releaseList();
    await settle();
    const whileSaving = list.shown();

    list.world.holdList = false;
    list.finish(1, "saved");
    await savingB;
    await settle();

    expect({ whileSaving, settled: list.shown(), server: list.server() }).toEqual({
      whileSaving: ["f", "a", "c", "b", "d", "e"],
      settled: ["f", "a", "c", "b", "d", "e"],
      server: ["f", "a", "c", "b", "d", "e"],
    });
    list.stop();
  });

  test("a refetch that read before a move saved, and lands after, does not undo it while another move saves", async () => {
    const list = reorderWorld(["a", "b", "c", "d"], 4);
    await settle();
    const savingA = list.move(before("d", "a"));
    await settle();
    const savingB = list.move(before("c", "b"));
    await settle();

    list.world.holdList = true;
    void list.refetch();
    await settle();
    list.finish(0, "saved");
    await savingA;
    await settle();
    list.releaseList();
    await settle();
    const afterOlderAnswer = list.shown();

    list.world.holdList = false;
    list.finish(1, "saved");
    await savingB;
    await settle();

    expect({ afterOlderAnswer, settled: list.shown(), server: list.server() }).toEqual({
      afterOlderAnswer: ["d", "a", "c", "b"],
      settled: ["d", "a", "c", "b"],
      server: ["d", "a", "c", "b"],
    });
    list.stop();
  });

  test("a refetch that already holds the moves still saving does not apply them twice", async () => {
    const list = reorderWorld(["a", "b", "c"], 3);
    await settle();
    list.world.commitOnArrival = true;
    const savingA = list.move(after("a", "c"));
    await settle();
    const savingB = list.move(before("c", "b"));
    await settle();
    expect(list.server()).toEqual(["c", "b", "a"]);

    void list.refetch();
    await settle();
    const afterRefetch = list.shown();
    list.finish(0, "saved");
    await savingA;
    await settle();
    const afterFirstAnswer = list.shown();
    list.finish(1, "saved");
    await savingB;
    await settle();

    expect({ afterRefetch, afterFirstAnswer, settled: list.shown() }).toEqual({
      afterRefetch: ["c", "b", "a"],
      afterFirstAnswer: ["c", "b", "a"],
      settled: ["c", "b", "a"],
    });
    list.stop();
  });

  test("moves keep the order they were made in when the later one's answer comes first", async () => {
    const list = reorderWorld(["a", "b", "c"], 3);
    await settle();
    list.world.commitOnArrival = true;
    const savingA = list.move(after("a", "c"));
    await settle();
    const savingB = list.move(before("c", "b"));
    await settle();

    list.finish(1, "saved");
    await savingB;
    await settle();
    const afterLaterAnswer = list.shown();
    list.finish(0, "saved");
    await savingA;
    await settle();

    expect({ afterLaterAnswer, settled: list.shown(), server: list.server() }).toEqual({
      afterLaterAnswer: ["c", "b", "a"],
      settled: ["c", "b", "a"],
      server: ["c", "b", "a"],
    });
    list.stop();
  });

  test("a page load that lands after a move failed, while a saved move still waits, does not put the failed move back", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e", "f"], 3);
    await settle();
    const savingA = list.move(before("c", "a"));
    await settle();
    const savingB = list.move(before("b", "a"));
    await settle();
    list.world.holdList = true;
    void list.loadMore();
    await settle();

    list.world.holdOther = true;
    list.finish(1, "saved");
    await settle();
    list.finish(0, "failed");
    await savingA;
    await settle();
    const afterFailure = list.shown();
    list.releaseList();
    await settle();
    const afterPageLoad = list.shown();

    list.world.holdList = false;
    list.world.holdOther = false;
    for (const release of list.world.heldOther.splice(0)) release();
    await savingB;
    await settle();

    expect({ afterFailure, afterPageLoad, settled: list.shown(), server: list.server() }).toEqual({
      afterFailure: ["b", "a", "c"],
      afterPageLoad: ["b", "a", "c", "d", "e", "f"],
      settled: ["b", "a", "c", "d", "e", "f"],
      server: ["b", "a", "c", "d", "e", "f"],
    });
    list.stop();
  });

  test("a move that fails after another account signed in leaves that account's page load alone", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e", "f"], 3);
    await settle();
    const lastAccounts = list.move(before("c", "a"));
    await settle();
    list.setServer(["u", "v", "w", "x", "y", "z"]);
    void list.queryClient.resetQueries();
    await settle();
    expect(list.shown()).toEqual(["u", "v", "w"]);

    list.world.holdList = true;
    void list.loadMore();
    await settle();
    list.finish(0, "failed");
    await lastAccounts;
    await settle();
    list.world.holdList = false;
    while (list.world.heldList.length > 0) {
      list.releaseList();
      await settle();
    }

    expect(list.shown()).toEqual(["u", "v", "w", "x", "y", "z"]);
    list.stop();
  });

  test("a move whose list resets while it starts writes nothing after sign-out", async () => {
    const list = reorderWorld(["a", "b", "c"], 3);
    await settle();
    list.world.holdList = true;
    void list.refetch();
    await settle();
    list.world.holdList = false;
    list.world.listAnswersAtOnce = true;
    let reset = false;
    const stopResetting = list.queryClient.getQueryCache().subscribe((event) => {
      if (
        !reset &&
        event.type === "updated" &&
        event.action.type === "setState" &&
        event.query.state.fetchStatus === "idle"
      ) {
        reset = true;
        void list.queryClient.resetQueries();
      }
    });
    const moving = list.move(before("c", "a"));
    await settle();
    stopResetting();

    list.queryClient.clear();
    for (const save of list.world.saves) save.finish("failed");
    await moving;
    await settle();

    expect({ reset, cached: list.cached() }).toEqual({ reset: true, cached: undefined });
    list.stop();
  });

  test("one move run twice settles, so a later refetch shows the server's order", async () => {
    const list = reorderWorld(["a", "b", "c"], 3);
    await settle();
    const quiet = spyOn(console, "error").mockImplementation(() => {});
    const shared = before("c", "a");
    const both = Promise.all([list.move(shared), list.move(shared)]);
    await settle();
    list.finish(1, "saved");
    await settle();
    list.finish(0, "failed");
    await both;
    await settle();
    quiet.mockRestore();

    list.setServer(["b", "a", "c"]);
    void list.refetch();
    await settle();

    expect(list.shown()).toEqual(["b", "a", "c"]);
    list.stop();
  });

  test("a move keeps every row on screen after a row was taken off an earlier page", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e", "f"], 3);
    await settle();
    void list.loadMore();
    await settle();
    list.setServer(["a", "c", "d", "e", "f"]);
    list.queryClient.setQueryData<Pages>(
      LIST_KEY,
      (pages) =>
        pages && {
          ...pages,
          pages: pages.pages.map((page) => ({
            ...page,
            items: page.items.filter(({ id }) => id !== "b"),
            totalCount: 5,
          })),
        },
    );

    const saving = list.move(before("f", "a"));
    await settle();
    const whileSaving = list.shown();
    list.finish(0, "saved");
    await saving;
    await settle();

    expect({ whileSaving, settled: list.shown() }).toEqual({
      whileSaving: ["f", "a", "c", "d", "e"],
      settled: ["f", "a", "c", "d", "e"],
    });
    list.stop();
  });

  test("a row that a page load repeated moves once, and saves", async () => {
    const list = reorderWorld(["a", "b", "c", "d", "e"], 3);
    await settle();
    list.setServer(["new", "a", "b", "c", "d", "e"]);
    void list.loadMore();
    await settle();
    expect(list.shown()).toEqual(["a", "b", "c", "c", "d", "e"]);

    const saving = list.move(before("c", "a"));
    await settle();
    const whileSaving = list.shown();
    list.finish(0, "saved");
    const saved = await saving;
    await settle();

    expect({ whileSaving, isSaved: saved.isOk(), settled: list.shown() }).toEqual({
      whileSaving: ["c", "a", "b", "d", "e"],
      isSaved: true,
      settled: ["new", "c", "a", "b", "d", "e"],
    });
    list.stop();
  });

  test("a page load never shows a row twice", async () => {
    const list = reorderWorld(["a", "b", "c", "d"], 3);
    await settle();
    const toEnd = list.move({ movedIds: ["a"], anchorId: null, placement: "after" });
    await settle();
    const other = list.move(before("c", "b"));
    await settle();
    list.finish(0, "saved");
    await toEnd;
    await settle();
    void list.loadMore();
    await settle();
    const whileSaving = list.shown();

    list.finish(1, "saved");
    await other;
    await settle();

    expect({
      repeated: whileSaving.filter((id, index) => whileSaving.indexOf(id) !== index),
      settled: list.shown(),
      server: list.server(),
    }).toEqual({
      repeated: [],
      settled: ["c", "b", "d", "a"],
      server: ["c", "b", "d", "a"],
    });
    list.stop();
  });
});

function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 16_807) % 2_147_483_647;
    return (state - 1) / 2_147_483_646;
  };
}

const pagesOf = (data: Pages) => data.pages.map((page) => page.items.map((item) => item.id));

function paged(ids: readonly string[], like: readonly (readonly string[])[]) {
  let from = 0;
  return like.map((page) => {
    const slice = ids.slice(from, from + page.length);
    from += page.length;
    return slice;
  });
}

async function interleave(seed: number, withSlowOtherQuery: boolean) {
  const draw = seededRandom(seed);
  const pick = (count: number) => Math.floor(draw() * count);
  const list = reorderWorld(["a", "b", "c", "d", "e", "f", "g", "h"], 3);
  type Run = { readonly intent: PositionOrderInput; failed: boolean; settled: boolean };
  let known: string[][] = [];
  let base: string[][] = [];
  let runs: Run[] = [];
  const unfinished: Run[] = [];
  const expected = () =>
    runs.length === 0
      ? known
      : paged(
          runs
            .filter((run) => !run.failed)
            .reduce((ids, run) => moved(ids, run.intent), base.flat()),
          base,
        );
  const stopModel = list.queryClient.getQueryCache().subscribe((event) => {
    if (event.query.queryHash !== hashKey(LIST_KEY)) return;
    if (event.type !== "updated" || event.action.type !== "success" || event.action.manual) return;
    const answered = pagesOf(event.action.data as Pages);
    if (runs.length === 0) {
      known = answered;
      return;
    }
    if (!event.query.state.fetchMeta?.fetchMore) return;
    const onScreen = new Set(base.flat());
    base = [
      ...base,
      ...answered.slice(base.length).map((page) => page.filter((id) => !onScreen.has(id))),
    ];
  });
  await settle();
  const writes: Promise<unknown>[] = [];
  const trace: string[] = [];
  const settleRun = (run: Run) => {
    run.settled = true;
    if (runs.every((each) => each.settled)) {
      known = expected();
      runs = [];
    }
  };
  const finish = (outcome: Outcome) => {
    const [run] = unfinished.splice(pick(unfinished.length), 1);
    if (!run) return;
    trace.push(`${outcome} ${run.intent.movedIds[0]}`);
    if (outcome === "failed") run.failed = true;
    list.world.saves.find((save) => save.intent === run.intent)?.finish(outcome);
  };

  let broke: string | undefined;
  for (let step = 0; step < 16 && !broke; step += 1) {
    const roll = draw();
    const shown = list.shown();
    if (roll < 0.25 && unfinished.length < 3 && shown.length >= 2) {
      const movedId = shown[pick(shown.length)] ?? "a";
      const others = shown.filter((id) => id !== movedId);
      const intent: PositionOrderInput = {
        movedIds: [movedId],
        anchorId: others[pick(others.length)] ?? "a",
        placement: draw() < 0.5 ? "before" : "after",
      };
      trace.push(`move ${movedId} ${intent.placement} ${intent.anchorId}`);
      if (runs.length === 0) base = known;
      const run: Run = { intent, failed: false, settled: false };
      runs.push(run);
      unfinished.push(run);
      writes.push(list.move(intent).then(() => settleRun(run)));
    } else if (roll < 0.45 && unfinished.length > 0) {
      finish(draw() < 0.5 ? "saved" : "failed");
    } else if (roll < 0.55) {
      trace.push("refetch");
      void list.refetch();
    } else if (roll < 0.65 && list.hasNextPage()) {
      trace.push("load more");
      void list.loadMore();
    } else if (roll < 0.8) {
      if (list.world.heldList.length > 0) trace.push("list answer lands");
      list.releaseList();
    } else if (roll < 0.9) {
      list.world.holdList = !list.world.holdList;
      trace.push(`hold list ${list.world.holdList}`);
    } else if (withSlowOtherQuery) {
      if (draw() < 0.5) {
        list.world.holdOther = !list.world.holdOther;
        trace.push(`hold other ${list.world.holdOther}`);
      } else if (list.world.heldOther.length > 0) {
        trace.push("other answer lands");
        list.world.heldOther.shift()?.();
      }
    }
    await settle();
    const now = list.shown();
    const intent = expected().flat();
    if (now.join(",") !== intent.join(","))
      broke = `shown ${now.join("")} but the model has ${intent.join("")} after: ${trace.join("; ")}`;
  }

  list.world.holdList = false;
  list.world.holdOther = false;
  while (unfinished.length > 0) finish(draw() < 0.5 ? "saved" : "failed");
  for (let round = 0; round < 12; round += 1) {
    for (const release of list.world.heldList.splice(0)) release();
    for (const release of list.world.heldOther.splice(0)) release();
    await settle();
  }
  await Promise.all(writes);
  await settle();
  const ended = list.shown();
  const server = list.server().slice(0, ended.length);
  if (!broke && (list.queryClient.isFetching() > 0 || ended.join(",") !== server.join(",")))
    broke = `ended on ${ended.join("")} but the server has ${server.join("")} after: ${trace.join("; ")}`;
  stopModel();
  list.stop();
  cleanup();
  return broke;
}

test("random moves, saves, failures, refetches and page loads keep the list on the model", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const broken: string[] = [];
  for (let seed = 1; seed <= 16; seed += 1) {
    const broke = await interleave(seed, seed % 2 === 0);
    if (broke) broken.push(`seed ${seed}: ${broke}`);
  }
  quiet.mockRestore();
  expect(broken).toEqual([]);
});
