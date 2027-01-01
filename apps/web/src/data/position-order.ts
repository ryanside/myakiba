import { movedBeside } from "@myakiba/contracts/shared/moved-beside";
import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { hashKey } from "@tanstack/react-query";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import type { ApiFailure } from "./api";
import type { WritableFamily } from "./catalog";
import { StalePositionOrder } from "@/lib/errors/stale-position-order";
import { defineCommand, loadedRows, useResourceMutation } from "./client";
import type { Command, RefetchKey } from "./client";

const stale = () => Result.err(new StalePositionOrder({ message: "The saved order changed" }));

type OrderedPages = InfiniteData<
  {
    readonly items: { readonly id: string }[];
    readonly totalCount: number;
    readonly offset: number;
  },
  number
>;

type OrderedItems = readonly OrderedPages["pages"][number]["items"][number][];

type PendingMove = { readonly intent: PositionOrderInput; applied: boolean; settled: boolean };

type ListMoves = {
  base: OrderedPages | undefined;
  readonly moves: PendingMove[];
  readonly stopWatching: () => void;
};

const listMovesByClient = new WeakMap<QueryClient, Map<string, ListMoves>>();

function listMovesOf(queryClient: QueryClient) {
  let listMoves = listMovesByClient.get(queryClient);
  if (!listMoves) {
    listMoves = new Map();
    listMovesByClient.set(queryClient, listMoves);
  }
  return listMoves;
}

function applyMove(items: OrderedItems, intent: PositionOrderInput): OrderedItems | undefined {
  const moving = new Set(intent.movedIds);
  if (items.filter((item) => moving.has(item.id)).length !== intent.movedIds.length)
    return undefined;
  if (intent.anchorId !== null && moving.has(intent.anchorId)) return items;
  return movedBeside(items, (item) => item.id, intent);
}

function withMoves(list: OrderedPages, intents: readonly PositionOrderInput[]): OrderedPages {
  const items = intents.reduce(
    (moved, intent) => applyMove(moved, intent) ?? moved,
    loadedRows(list.pages),
  );
  const totalCount = list.pages.at(-1)?.totalCount ?? 0;
  let from = 0;
  return {
    ...list,
    pages: list.pages.map((page) => {
      const start = from;
      from += page.items.length;
      return { ...page, items: items.slice(start, from), totalCount };
    }),
  };
}

/**
 * Adds the pages loaded while moves save, without the rows already shown. Each row left out is a
 * new one further up that shows once the moves settle, so the count leaves it out too. Otherwise
 * the end of the list would load again without end.
 */
function withPagesLoaded(base: OrderedPages, answered: OrderedPages): OrderedPages {
  const shownIds = new Set(base.pages.flatMap((page) => page.items.map((item) => item.id)));
  return {
    ...answered,
    pages: [
      ...base.pages,
      ...answered.pages.slice(base.pages.length).map((page) => {
        const items = page.items.filter((item) => !shownIds.has(item.id));
        return { ...page, items, totalCount: page.totalCount - page.items.length + items.length };
      }),
    ],
  };
}

type PositionOrderMove = Command<PositionOrderInput, unknown, ApiFailure | StalePositionOrder>;

export function positionOrderCommand<const F extends WritableFamily>({
  family,
  queryKey,
  persist,
  additionalInvalidations = [],
  failureTitle,
}: {
  readonly family: F;
  readonly queryKey: RefetchKey<F>["queryKey"];
  readonly persist: (intent: PositionOrderInput) => Promise<Result<unknown, ApiFailure>>;
  readonly additionalInvalidations?: readonly RefetchKey<F>[];
  readonly failureTitle: string;
}): PositionOrderMove {
  const moveKey = hashKey(queryKey);
  const invalidatedBySave: readonly RefetchKey<F>[] = [
    { queryKey, exact: true, refetchType: "none" },
    ...additionalInvalidations,
  ];
  const show = (queryClient: QueryClient, list: ListMoves) => {
    if (!list.base) return;
    const applied = list.moves.filter((move) => move.applied).map((move) => move.intent);
    queryClient.setQueryData(queryKey, withMoves(list.base, applied));
  };
  const forget = (queryClient: QueryClient, list: ListMoves) => {
    list.base = undefined;
    list.stopWatching();
    listMovesOf(queryClient).delete(moveKey);
  };
  const refetchAfterCancel = async (queryClient: QueryClient) => {
    await queryClient.cancelQueries({ queryKey, exact: true });
    await queryClient.invalidateQueries({ queryKey, exact: true });
  };
  const watch = (queryClient: QueryClient) => {
    const list: ListMoves = {
      base: undefined,
      moves: [],
      stopWatching: queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryHash !== moveKey) return;
        if (event.type === "removed" || event.query.state.data === undefined) {
          forget(queryClient, list);
          return;
        }
        if (!list.base || event.type !== "updated") return;
        if (event.action.type !== "success" || event.action.manual) return;
        const answered = queryClient.getQueryData<OrderedPages>(queryKey);
        if (answered && event.query.state.fetchMeta?.fetchMore)
          list.base = withPagesLoaded(list.base, answered);
        show(queryClient, list);
      }),
    };
    listMovesOf(queryClient).set(moveKey, list);
    return list;
  };
  return defineCommand<PositionOrderInput, unknown, ApiFailure | StalePositionOrder, F>({
    invalidates: [family],
    refetchBy: "caller",
    persist,
    optimistic: async (queryClient, intent) => {
      const list = listMovesOf(queryClient).get(moveKey) ?? watch(queryClient);
      const move: PendingMove = { intent, applied: false, settled: false };
      list.moves.push(move);
      await queryClient.cancelQueries({ queryKey, exact: true });
      const current = queryClient.getQueryData<OrderedPages>(queryKey);
      if (!current || listMovesOf(queryClient).get(moveKey) !== list) return stale();
      list.base ??= current;
      if (!applyMove(loadedRows(current.pages), intent)) return stale();
      move.applied = true;
      show(queryClient, list);
      return Result.ok(() => {
        move.applied = false;
        show(queryClient, list);
      });
    },
    failureToast: () => ({ title: failureTitle }),
    saved: async (queryClient) => {
      await Promise.all(invalidatedBySave.map((filter) => queryClient.invalidateQueries(filter)));
    },
    settled: (queryClient, intent) => {
      const list = listMovesOf(queryClient).get(moveKey);
      const move = list?.moves.find((pending) => pending.intent === intent && !pending.settled);
      if (!list || !move) return;
      move.settled = true;
      if (list.moves.some((pending) => !pending.settled)) return;
      forget(queryClient, list);
      void refetchAfterCancel(queryClient);
    },
  });
}

export function usePositionOrderMutation(command: PositionOrderMove) {
  const { run, isPending } = useResourceMutation(command);
  return { move: run, isPending } as const;
}
