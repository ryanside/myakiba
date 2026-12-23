import { notifyManager, replaceEqualDeep, useQueryClient } from "@tanstack/react-query";
import type { Mutation, QueryClient } from "@tanstack/react-query";
import type { Result } from "better-result";
import { useCallback, useRef, useSyncExternalStore } from "react";

const isWaiting = ({ state }: Mutation) => state.status === "pending";

const hasFailed = ({ state }: Mutation) =>
  state.status === "error" || (state.data as Result<unknown, Error> | undefined)?.isErr() === true;

/** The writes of a queue, or of a command's `name`, that did not fail, from the first `starts` picks on. */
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

/**
 * What the writes of a queue, or of a command's `name`, were given, for each that is saving or
 * waits its turn, oldest first. A newer write that saved before an older one stays among them, so
 * the older one does not cover it.
 */
export function waitingInputs<Input>(queryClient: QueryClient, writes: string): readonly Input[] {
  return inputsOf(writesFrom(queryClient, writes, isWaiting));
}

/** What a write that just saved was given, and each newer one that saved before it. */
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
 * `waitingInputs` for a screen. It reads the writes themselves: `useMutationState` reports a write
 * a moment late, and the screen would show the old value in between. For the same reason a write
 * that saved stays until react-query has told the screen of the cache, which it does a task later.
 */
export function useWaitingInputs<Input>(writes: string): readonly Input[] {
  const queryClient = useQueryClient();
  const waiting = useRef<readonly Input[]>([]);
  const justSaved = useRef(new Set<Mutation>());
  return useSyncExternalStore(
    useCallback(
      (changed) =>
        queryClient.getMutationCache().subscribe((event) => {
          if (event.type === "updated" && event.action.type === "success") {
            const { mutation } = event;
            justSaved.current.add(mutation);
            notifyManager.schedule(() => {
              justSaved.current.delete(mutation);
              changed();
            });
          }
          changed();
        }),
      [queryClient],
    ),
    () => {
      const isShown = (write: Mutation) => isWaiting(write) || justSaved.current.has(write);
      waiting.current = replaceEqualDeep(
        waiting.current,
        inputsOf<Input>(writesFrom(queryClient, writes, isShown)),
      );
      return waiting.current;
    },
  );
}
