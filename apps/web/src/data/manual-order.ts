import type { PositionOrderInput } from "@myakiba/contracts/shared/position-order";
import type { QueryClient } from "@tanstack/react-query";
import type { Result } from "better-result";
import { useMemo } from "react";
import type { ApiFailure } from "./api";
import type { WritableFamily } from "./catalog";
import { defineCommand, invalidate, messageAs } from "./client";
import type { RefetchKey } from "./client";
import type { OrderedIds } from "./ordered-list";
import { useWaitingInputs } from "./waiting-inputs";

/** The ids as the move leaves them. A move whose rows or place are not listed changes nothing. */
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

/** The ids in the order the collector left them, with every move that still waits to save. */
export function useWaitingMoves(queue: string, ids: readonly string[]): readonly string[] {
  const moves = useWaitingInputs<PositionOrderInput>(queue);
  return useMemo(() => moves.reduce(withMove, ids), [moves, ids]);
}

/** Puts a saved move on the cached list, so the rows stay put until the refetch answers. */
function confirmMove(
  queryClient: QueryClient,
  queryKey: readonly unknown[],
  move: PositionOrderInput,
): void {
  queryClient.setQueryData<OrderedIds>(
    queryKey,
    (list) =>
      list && {
        ...list,
        ids: withMove(list.ids, move),
        ...(list.idsRead && { idsRead: withMove(list.idsRead, move) }),
      },
    // A row missing from the newest read counts as gone, and this is not a read.
    { updatedAt: queryClient.getQueryState(queryKey)?.dataUpdatedAt },
  );
}

/**
 * A move of rows in a list the collector arranges. Its queue sends moves in the order made and is
 * the only place an unsaved one lives, so a move that fails leaves the rows where they were.
 */
export function manualOrderCommand<
  const F extends WritableFamily,
  Move extends PositionOrderInput = PositionOrderInput,
>({
  queue,
  families,
  lists,
  arranged,
  persist,
  failureTitle,
}: {
  readonly queue: string;
  readonly families: readonly [F, ...F[]];
  /** What the key of every list of these rows starts with. Some show Manual Order under a filter. */
  readonly lists: (move: Move) => readonly RefetchKey<F>["queryKey"][];
  /** The key of the list that rows are moved in. */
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
    },
    // A drag shows where the row went. A move to an end takes it out of sight.
    successTitle: ({ anchorId, placement }) => {
      if (anchorId !== null) return;
      return placement === "before" ? "Moved to top" : "Moved to bottom";
    },
    failureToast: messageAs("title", () => failureTitle),
  });
}
