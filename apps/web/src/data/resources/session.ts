import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { forgetWrites } from "../client";

export function useClearServerData() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    forgetWrites(queryClient);
    queryClient.clear();
  }, [queryClient]);
}

export function useResetServerData() {
  const queryClient = useQueryClient();
  return useCallback(() => {
    forgetWrites(queryClient);
    return queryClient.resetQueries();
  }, [queryClient]);
}
