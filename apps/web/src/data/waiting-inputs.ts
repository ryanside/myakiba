import { replaceEqualDeep, useQueryClient } from "@tanstack/react-query";
import type { Mutation, QueryClient } from "@tanstack/react-query";
import type { Result } from "better-result";
import { useCallback, useRef, useSyncExternalStore } from "react";

const isWaiting = ({ state }: Mutation) => state.status === "pending";

const hasFailed = ({ state }: Mutation) =>
  state.status === "error" || (state.data as Result<unknown, Error> | undefined)?.isErr() === true;

function writesFrom(
  queryClient: QueryClient,
  writes: string,
  starts: (write: Mutation) => boolean,
): readonly Mutation[] {
  const all = queryClient.getMutationCache().findAll({
    predicate: ({ options }) => options.scope?.id === writes || options.mutationKey?.[0] === writes,
  });
  const first = all.findIndex(starts);
  return first === -1 ? [] : all.slice(first).filter((write) => !hasFailed(write));
}

const inputsOf = <Input>(writes: readonly Mutation[]): readonly Input[] =>
  writes.map(({ state }) => state.variables as Input);

export function inputsSinceOldestWaiting<Input>(
  queryClient: QueryClient,
  writes: string,
): readonly Input[] {
  return inputsOf(writesFrom(queryClient, writes, isWaiting));
}

export function savedInputs<Input>(
  queryClient: QueryClient,
  writes: string,
  saved: Input,
): readonly Input[] {
  const isSaved = (write: Mutation) => write.state.variables === saved;
  return inputsOf(
    writesFrom(queryClient, writes, isSaved).filter((write) => isSaved(write) || !isWaiting(write)),
  );
}

/**
 * `inputsSinceOldestWaiting` for a screen. It reads the writes themselves: `useMutationState`
 * reports a write a moment late, and the screen would show the old value in between.
 */
export function useInputsSinceOldestWaiting<Input>(writes: string): readonly Input[] {
  const queryClient = useQueryClient();
  const waiting = useRef<readonly Input[]>([]);
  return useSyncExternalStore(
    useCallback((changed) => queryClient.getMutationCache().subscribe(changed), [queryClient]),
    () => {
      waiting.current = replaceEqualDeep(
        waiting.current,
        inputsSinceOldestWaiting<Input>(queryClient, writes),
      );
      return waiting.current;
    },
  );
}
