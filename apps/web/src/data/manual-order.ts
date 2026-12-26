import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import { hashKey } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type { Result } from "better-result";
import { useMemo } from "react";
import type { ApiFailure } from "./api";
import type { WritableFamily } from "./catalog";
import { defineCommand, invalidate, messageAs } from "./client";
import type { RefetchKey } from "./client";
import { NO_IDS } from "./ordered-list";
import type { OrderedIds } from "./ordered-list";
import { patchCached } from "./row-edit";
import { inputsSinceOldestWaiting, useInputsSinceOldestWaiting } from "./waiting-inputs";

function withMove(
  ids: readonly string[],
  { movedIds, anchorId, placement }: PositionOrderInput,
): readonly string[] {
  const moving = new Set(movedIds);
  const moved = ids.filter((id) => moving.has(id));
  const rest = ids.filter((id) => !moving.has(id));
  const anchor = anchorId === null ? -1 : rest.indexOf(anchorId);
  if (moved.length === 0 || (anchorId !== null && anchor === -1)) return ids;
  const end = placement === "before" ? 0 : rest.length;
  const place = anchorId === null ? end : anchor + (placement === "after" ? 1 : 0);
  return [...rest.slice(0, place), ...moved, ...rest.slice(place)];
}

function withMovesPastHiddenRows(
  { ids, idsRead = ids }: Pick<OrderedIds, "ids" | "idsRead">,
  moves: readonly PositionOrderInput[],
): readonly string[] {
  const shown = new Set(ids);
  return moves.reduce(withMove, idsRead).filter((id) => shown.has(id));
}

export function useWaitingMoves(queue: string, list: OrderedIds | undefined): readonly string[] {
  const moves = useInputsSinceOldestWaiting<PositionOrderInput>(queue);
  return useMemo(() => {
    if (!list) return NO_IDS;
    return moves.length > 0 ? withMovesPastHiddenRows(list, moves) : list.ids;
  }, [moves, list]);
}

function confirmMove(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  move: PositionOrderInput,
): void {
  patchCached<OrderedIds>(queryClient, queryKey, (list) => ({
    ...list,
    ids: withMovesPastHiddenRows(list, [move]),
    ...(list.idsRead && { idsRead: withMove(list.idsRead, move) }),
  }));
}

export function manualOrderCommand<
  const F extends WritableFamily,
  Move extends PositionOrderInput = PositionOrderInput,
>({
  queue,
  families,
  lists,
  alsoShownIn = () => [],
  arranged,
  persist,
  failureTitle,
}: {
  readonly queue: string;
  readonly families: readonly [F, ...F[]];
  readonly lists: (move: Move) => readonly RefetchKey<F>["queryKey"][];
  /**
   * Reads that show something of this order without listing its rows. Each move marks them stale,
   * and those on screen are asked again only after the last waiting move that changes them.
   */
  readonly alsoShownIn?: (move: Move) => readonly RefetchKey<F>["queryKey"][];
  readonly arranged: (move: Move) => readonly unknown[];
  readonly persist: (move: Move) => Promise<Result<unknown, ApiFailure>>;
  readonly failureTitle: string;
}) {
  return defineCommand<Move, unknown, ApiFailure, F>({
    queue,
    invalidates: families,
    refetchBy: "caller",
    persist,
    saved: async (queryClient, move) => confirmMove(queryClient, arranged(move), move),
    settled: (queryClient, move) => {
      for (const queryKey of lists(move)) void invalidate(queryClient, { queryKey });
      const laterMoves = inputsSinceOldestWaiting<Move>(queryClient, queue).slice(1);
      const changedAgain = new Set(laterMoves.flatMap(alsoShownIn).map(hashKey));
      for (const queryKey of alsoShownIn(move)) {
        const refetchType = changedAgain.has(hashKey(queryKey)) ? "none" : "active";
        void invalidate(queryClient, { queryKey, refetchType });
      }
    },
    successTitle: ({ anchorId, placement }) => {
      if (anchorId !== null) return;
      return placement === "before" ? "Moved to top" : "Moved to bottom";
    },
    failureToast: messageAs("title", () => failureTitle),
  });
}
