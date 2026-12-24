import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { forgetWrites } from "../client";

/** Drops every cached read and waiting write, for when the signed-in account goes away. */
export function useClearServerData() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    forgetWrites(queryClient);
    queryClient.clear();
  }, [queryClient]);
}

/**
 * Empties every cached read, refetches the ones on screen and drops every waiting write, for when
 * another account signs in.
 */
export function useResetServerData() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    forgetWrites(queryClient);
    return queryClient.resetQueries();
  }, [queryClient]);
}
