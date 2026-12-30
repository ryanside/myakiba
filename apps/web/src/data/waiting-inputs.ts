import { notifyManager, replaceEqualDeep, useQueryClient } from "@tanstack/react-query";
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
 * `useMutationState` reports a write a moment late, and react-query tells a screen of a changed
 * cache a task later.
 */
export function useInputsSinceOldestWaiting<Input>(writes: string): readonly Input[] {
  const queryClient = useQueryClient();
  const waiting = useRef<readonly Input[]>([]);
  const justSaved = useRef(new Set<Mutation>());
  return useSyncExternalStore(
    useCallback(
      (changed) =>
        queryClient.getMutationCache().subscribe((event) => {
          // A component that starts to use a mutation says so while it renders, when React allows no
          // other component to update.
          if (event.type.startsWith("observer")) return;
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
