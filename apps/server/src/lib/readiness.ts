import { Result } from "better-result";
import { log } from "evlog";

export type Dependency = {
  readonly name: string;
  readonly ping: () => Promise<void>;
};

/** An Err holds the reason the ping failed. */
type Ping = Result<void, string>;
type Waiter = (answer: Ping) => void;

/** Answers the names of the dependencies that fail, each once. Two may share a name. */
export const readinessCheck = (
  dependencies: readonly Dependency[],
  timeoutMs: number,
): (() => Promise<string[]>) => {
  const waitersOf = new Map<Dependency, Set<Waiter>>();

  const probe = async (dependency: Dependency, waiters: Set<Waiter>): Promise<void> => {
    const answer = await Result.tryPromise({
      try: () => dependency.ping(),
      catch: (error) => {
        const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
        return cause instanceof Error ? cause.message : String(cause);
      },
    });
    waitersOf.delete(dependency);
    for (const settle of waiters) settle(answer);
  };

  const pingOf = (dependency: Dependency): Promise<Ping> =>
    new Promise((resolve) => {
      const pending = waitersOf.get(dependency);
      const waiters = pending ?? new Set<Waiter>();
      const timer = setTimeout(() => {
        waiters.delete(settle);
        resolve(Result.err(`no answer within ${timeoutMs} ms`));
      }, timeoutMs);
      const settle: Waiter = (answer) => {
        clearTimeout(timer);
        resolve(answer);
      };
      waiters.add(settle);
      if (pending) return;
      waitersOf.set(dependency, waiters);
      void probe(dependency, waiters);
    });

  const failedPing = async (dependency: Dependency): Promise<string | undefined> => {
    const answer = await pingOf(dependency);
    if (answer.isOk()) return undefined;
    log.error({
      msg: "health check failed",
      dependency: dependency.name,
      reason: answer.error,
    });
    return dependency.name;
  };

  return async () => {
    const failed = await Promise.all(dependencies.map(failedPing));
    return [...new Set(failed.filter((name) => name !== undefined))];
  };
};
