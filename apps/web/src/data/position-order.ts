import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { hashKey } from "@tanstack/react-query";
import type { InfiniteData, QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import type { ApiFailure } from "./api";
import type { WritableFamily } from "./catalog";
import { StalePositionOrder } from "@/lib/errors/stale-position-order";
import { defineCommand, useResourceMutation } from "./client";
import type { Command, RefetchKey } from "./client";

const stale = () => Result.err(new StalePositionOrder({ message: "The saved order changed" }));

type OrderedPages = InfiniteData<
  {
    readonly items: { readonly id: string }[];
    readonly totalCount: number;
    readonly limit: number;
    readonly offset: number;
  },
  number
>;

type OrderedItems = OrderedPages["pages"][number]["items"];

type PendingMove = { readonly intent: PositionOrderInput; saving: boolean };

/**
 * The moves of one list from start to settle, over the list as the server last answered it with
 * each saved move applied. The screen shows that list with every move still saving applied.
 */
type ListMoves = {
  server: OrderedPages | undefined;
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

/** The items after a move, or undefined when they no longer hold what the move names. */
function applyMove(items: OrderedItems, intent: PositionOrderInput): OrderedItems | undefined {
  const movedIdSet = new Set(intent.movedIds);
  const movedItems = items.filter((item) => movedIdSet.has(item.id));
  if (movedItems.length !== intent.movedIds.length) return undefined;
  if (intent.anchorId !== null && movedIdSet.has(intent.anchorId)) return items;

  const remainingItems = items.filter((item) => !movedIdSet.has(item.id));
  let insertionIndex: number;
  if (intent.anchorId === null) {
    insertionIndex = intent.placement === "before" ? 0 : remainingItems.length;
  } else {
    const anchorIndex = remainingItems.findIndex((item) => item.id === intent.anchorId);
    if (anchorIndex === -1) return undefined;
    insertionIndex = anchorIndex + (intent.placement === "after" ? 1 : 0);
  }
  return [
    ...remainingItems.slice(0, insertionIndex),
    ...movedItems,
    ...remainingItems.slice(insertionIndex),
  ];
}

function withMoves(list: OrderedPages, intents: readonly PositionOrderInput[]): OrderedPages {
  const items = intents.reduce(
    (moved, intent) => applyMove(moved, intent) ?? moved,
    list.pages.flatMap((page) => page.items),
  );
  return {
    ...list,
    pages: list.pages.map((page) => ({
      ...page,
      items: items.slice(page.offset, page.offset + page.items.length),
    })),
  };
}

const savingIntents = (list: ListMoves) =>
  list.moves.filter((move) => move.saving).map((move) => move.intent);

type PositionOrderMove = Command<PositionOrderInput, unknown, ApiFailure | StalePositionOrder>;

/**
 * A move of items within one ordered list. It patches the list's cache at once, and the list
 * refetches once no move of it is still saving, saved or failed. Until then the list shows what the server
 * answered with every move still saving applied, through a refetch or another move's failure.
 * When the cache removes or resets the list, as at sign-out, its moves stop drawing it.
 */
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
    if (list.server)
      queryClient.setQueryData(queryKey, withMoves(list.server, savingIntents(list)));
  };
  const watch = (queryClient: QueryClient) => {
    const list: ListMoves = {
      server: undefined,
      moves: [],
      stopWatching: queryClient.getQueryCache().subscribe((event) => {
        if (event.query.queryHash !== moveKey) return;
        if (event.type === "removed" || event.query.state.data === undefined) {
          list.server = undefined;
          list.stopWatching();
          listMovesOf(queryClient).delete(moveKey);
          return;
        }
        if (event.type !== "updated") return;
        if (event.action.type !== "success" || event.action.manual) return;
        const answered = queryClient.getQueryData<OrderedPages>(queryKey);
        // A page load keeps the pages on screen, moves still saving included, and adds the next.
        list.server =
          list.server && answered && event.query.state.fetchMeta?.fetchMore
            ? {
                ...answered,
                pages: [...list.server.pages, ...answered.pages.slice(list.server.pages.length)],
              }
            : answered;
        if (savingIntents(list).length > 0) show(queryClient, list);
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
      const move: PendingMove = { intent, saving: false };
      list.moves.push(move);
      await queryClient.cancelQueries({ queryKey, exact: true });
      const current = queryClient.getQueryData<OrderedPages>(queryKey);
      if (!current) return stale();
      if (savingIntents(list).length === 0) list.server = current;
      if (
        !applyMove(
          current.pages.flatMap((page) => page.items),
          intent,
        )
      )
        return stale();
      move.saving = true;
      show(queryClient, list);
      return Result.ok(() => {
        if (!move.saving) return;
        move.saving = false;
        show(queryClient, list);
      });
    },
    failureToast: () => ({ title: failureTitle }),
    saved: async (queryClient, intent) => {
      const list = listMovesOf(queryClient).get(moveKey);
      const move = list?.moves.find((pending) => pending.intent === intent && pending.saving);
      if (list?.server && move) {
        move.saving = false;
        list.server = withMoves(list.server, [intent]);
        show(queryClient, list);
      }
      await Promise.all(invalidatedBySave.map((filter) => queryClient.invalidateQueries(filter)));
    },
    settled: (queryClient, intent) => {
      const listMoves = listMovesOf(queryClient);
      const list = listMoves.get(moveKey);
      if (list) {
        const settledAt = list.moves.findIndex(
          (pending) => pending.intent === intent && !pending.saving,
        );
        if (settledAt !== -1) list.moves.splice(settledAt, 1);
        if (list.moves.length > 0) return;
        list.stopWatching();
        listMoves.delete(moveKey);
      }
      void queryClient.invalidateQueries({ queryKey, exact: true });
    },
  });
}

export function usePositionOrderMutation(command: PositionOrderMove) {
  const { run, isPending } = useResourceMutation(command);
  return { move: run, isPending } as const;
}
