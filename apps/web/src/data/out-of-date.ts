import { notifyManager, useQueryClient } from "@tanstack/react-query";
import type { Query, QueryClient } from "@tanstack/react-query";
import { useCallback, useSyncExternalStore } from "react";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { inFamilies, refreshResultFamilies } from "./catalog";

/**
 * A read on screen that failed after it once worked. A failed next page leaves the pages above it
 * as they were, and a 404 says that the record is gone.
 */
const isOutOfDate = ({ state, queryKey }: Query): boolean =>
  state.status === "error" &&
  state.data !== undefined &&
  !state.fetchMeta?.fetchMore &&
  !ApiNotFound.is(state.error) &&
  inFamilies(queryKey, refreshResultFamilies);

const OUT_OF_DATE = { type: "active", predicate: isOutOfDate } as const;

function outOfDateState(queryClient: QueryClient): "none" | "failed" | "retrying" {
  const reads = queryClient.getQueryCache().findAll(OUT_OF_DATE);
  if (reads.length === 0) return "none";
  return reads.some(({ state }) => state.fetchStatus === "fetching") ? "retrying" : "failed";
}

export function useOutOfDateReads() {
  const queryClient = useQueryClient();
  const state = useSyncExternalStore(
    useCallback(
      (changed) => queryClient.getQueryCache().subscribe(notifyManager.batchCalls(changed)),
      [queryClient],
    ),
    () => outOfDateState(queryClient),
  );
  const retry = useCallback(() => queryClient.refetchQueries(OUT_OF_DATE), [queryClient]);
  return { state, retry } as const;
}
