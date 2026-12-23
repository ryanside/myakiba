import { replaceEqualDeep, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useSyncExternalStore } from "react";

/**
 * What a queue's writes were given, for each that is saving or waits its turn, oldest first. It
 * reads the queue itself: `useMutationState` reports a write a moment late, and the screen would
 * show the old value in between.
 */
export function useWaitingInputs<Input>(queue: string): readonly Input[] {
  const mutations = useQueryClient().getMutationCache();
  const waiting = useRef<readonly Input[]>([]);
  return useSyncExternalStore(
    useCallback((changed) => mutations.subscribe(changed), [mutations]),
    () => {
      const inputs = mutations
        .findAll({ status: "pending", predicate: ({ options }) => options.scope?.id === queue })
        .map(({ state }) => state.variables as Input);
      waiting.current = replaceEqualDeep(waiting.current, inputs);
      return waiting.current;
    },
  );
}
