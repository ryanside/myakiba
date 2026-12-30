import {
  infiniteQueryOptions,
  QueryCache,
  QueryClient,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { InvalidateQueryFilters, QueryFunctionContext } from "@tanstack/react-query";
import { Panic, Result } from "better-result";
import { useRef } from "react";
import { toast } from "@/components/ui/toast";
import type { ToastExtras } from "@/components/ui/toast";
import { asFailure, asPanic, DEFECT_TEXT, reportDefect } from "@/lib/as-panic";
import { WriteFailed } from "@/lib/errors/write-failed";
import { inFamilies } from "./catalog";
import type { Family, RootOf, WritableFamily } from "./catalog";

export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (Panic.is(error)) reportDefect(error);
      },
    }),
  });
}

type ReadFailure<Failure> = Failure | Panic;

async function settle<Value, Failure>(load: () => Promise<Result<Value, Failure>>): Promise<Value> {
  let result: Result<Value, Failure>;
  try {
    result = await load();
  } catch (error) {
    throw asPanic(error);
  }
  if (result.isErr()) throw asFailure(result.error);
  return result.value;
}

const prefetch = Symbol("prefetch");

type Preloadable<Input> = {
  readonly [prefetch]: (queryClient: QueryClient, input: Input) => Promise<void>;
};

type InputArg<Input> = undefined extends Input ? [input?: Input] : [input: Input];

export function preload<Input>(
  queryClient: QueryClient,
  read: Preloadable<Input>,
  ...[input]: InputArg<Input>
): Promise<void> {
  return read[prefetch](queryClient, input as Input);
}

export async function preloadPage(
  cause: "preload" | "enter" | "stay",
  preloads: () => readonly Promise<void>[],
): Promise<void> {
  if (cause === "stay") return;
  const loading = Promise.all(preloads());
  if (cause === "preload") await loading;
}

type OffsetPage = { readonly items: readonly unknown[]; readonly totalCount: number };

export function offsetAfterLoaded(lastPage: OffsetPage, allPages: readonly OffsetPage[]) {
  const loadedCount = allPages.reduce((count, page) => count + page.items.length, 0);
  return loadedCount < lastPage.totalCount ? loadedCount : undefined;
}

/** A read that asks again on a timer is there to be new, so it may not also count as fresh for a while. */
type ReadCache = { readonly gcTime?: number } & (
  | { readonly staleTime?: number; readonly refetchInterval?: never }
  | { readonly refetchInterval: number; readonly staleTime?: never }
);

type RootedReadSpec<F extends Family, Input, Data, Failure> = ReadCache & {
  readonly retry?: false | ((failures: number, error: ReadFailure<Failure>) => boolean);
  readonly key: (input: Input) => readonly [RootOf<F>, ...unknown[]];
  readonly load: (
    input: Input,
    context: Pick<QueryFunctionContext, "client" | "signal">,
  ) => Promise<Result<Data, Failure>>;
  readonly keepPrevious?: (previousData: Data, input: Input) => boolean;
};

export function rootedRead<F extends Family, Input, Data, Failure>(
  family: F,
  { key, load, keepPrevious, ...cache }: RootedReadSpec<F, Input, Data, Failure>,
) {
  const options = (input: Input) =>
    queryOptions<Data, ReadFailure<Failure>, Data, ReturnType<typeof key>>({
      ...cache,
      // This must be a new function on each render. Given the same one again, react-query shows the
      // copy it took when the input changed, without what a save has since written into that data.
      placeholderData:
        keepPrevious &&
        ((previousData) =>
          previousData !== undefined && keepPrevious(previousData, input)
            ? previousData
            : undefined),
      queryKey: key(input),
      queryFn: (context) => settle(() => load(input, context)),
    });
  return {
    family,
    key,
    options,
    [prefetch]: (queryClient: QueryClient, input: Input) =>
      queryClient.prefetchQuery(options(input)),
  };
}

export type RootedRead<F extends Family, Input, Data, Failure> = ReturnType<
  typeof rootedRead<F, Input, Data, Failure>
>;

type ReadSwitch = { readonly enabled?: boolean };

type ReadArgs<Input> = undefined extends Input
  ? [input?: Input, readSwitch?: ReadSwitch]
  : [input: Input, readSwitch?: ReadSwitch];

export function useRead<F extends Family, Input, Data, Failure>(
  read: RootedRead<F, Input, Data, Failure>,
  ...[input, readSwitch]: ReadArgs<Input>
) {
  const enabled = readSwitch?.enabled;
  return useQuery({ ...read.options(input as Input), ...(enabled !== undefined && { enabled }) });
}

export function useReads<F extends Family, Input, Data, Failure>(
  read: RootedRead<F, Input, Data, Failure>,
  inputs: readonly Input[],
) {
  return useQueries({ queries: inputs.map((input) => read.options(input)) });
}

type RootedInfiniteReadSpec<F extends Family, Input, Page, Failure> = {
  readonly key: (input: Input) => readonly [RootOf<F>, ...unknown[]];
  readonly loadPage: (input: Input, offset: number) => Promise<Result<Page, Failure>>;
  readonly nextOffset: (
    lastPage: Page,
    allPages: readonly Page[],
    lastOffset: number,
  ) => number | undefined;
  readonly staleTime?: number;
  readonly retry?: false;
};

export function rootedInfiniteRead<F extends Family, Input, Page, Failure>(
  family: F,
  { key, loadPage, nextOffset, ...cache }: RootedInfiniteReadSpec<F, Input, Page, Failure>,
) {
  const options = (input: Input) =>
    infiniteQueryOptions({
      ...cache,
      queryKey: key(input),
      queryFn: ({ pageParam }): Promise<Page> => settle(() => loadPage(input, pageParam)),
      initialPageParam: 0,
      getNextPageParam: nextOffset,
    });
  return {
    family,
    key,
    options,
    [prefetch]: (queryClient: QueryClient, input: Input) =>
      queryClient.prefetchInfiniteQuery(options(input)),
  };
}

type RootedInfiniteRead<F extends Family, Input, Page, Failure> = ReturnType<
  typeof rootedInfiniteRead<F, Input, Page, Failure>
>;

export function useRootedInfiniteRead<F extends Family, Input, Page, Failure>(
  read: RootedInfiniteRead<F, Input, Page, Failure>,
  ...[input, readSwitch]: ReadArgs<Input>
) {
  const enabled = readSwitch?.enabled;
  return useInfiniteQuery({
    ...read.options(input as Input),
    ...(enabled !== undefined && { enabled }),
  });
}

/**
 * Marks queries stale and refetches the ones on screen. It first stops their loads still running,
 * since react-query would take the answer of a first load, or of a page left behind, as fresh,
 * though the server read it before the write. A load that its screen starts itself runs on, since
 * nothing here would start it again.
 */
export function invalidate(
  queryClient: QueryClient,
  filters: InvalidateQueryFilters,
): Promise<void> {
  if (filters.refetchType !== "none") {
    void queryClient.cancelQueries({
      ...filters,
      predicate: (query) =>
        (query.isActive() || query.getObserversCount() === 0) &&
        (filters.predicate?.(query) ?? true),
    });
  }
  return queryClient.invalidateQueries(filters);
}

export function invalidateFamilies(
  queryClient: QueryClient,
  families: readonly Family[],
): Promise<void> {
  return invalidate(queryClient, { predicate: (query) => inFamilies(query.queryKey, families) });
}

export type Rollback = () => void;

export type FailureToast = {
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  readonly timeout?: number;
  readonly data?: ToastExtras;
};

export function messageAs<Input>(place: "title" | "description", title: (input: Input) => string) {
  return (input: Input, failure: Error | null): FailureToast => {
    if (failure === null) return { title: title(input) };
    if (place === "title") return { title: failure.message };
    return { title: title(input), description: failure.message };
  };
}

export type RefetchKey<F extends WritableFamily> = {
  readonly queryKey: readonly [RootOf<F>, ...unknown[]];
  readonly exact?: true;
  readonly refetchType?: "none";
};

type CachePatches<Input, Output, Failure> = {
  readonly optimistic: (
    queryClient: QueryClient,
    input: Input,
  ) => Promise<Result<Rollback | null, Failure>>;
  readonly saved: (queryClient: QueryClient, input: Input, output: Output) => Promise<void>;
};

type RefetchKeys<Input, Output, F extends WritableFamily> = (
  input: Input,
  output: Output,
) => readonly RefetchKey<F>[] | undefined;

/**
 * A write that says it is done before its refetch answers has to put what it saved on screen some
 * other way: by a patch of the cache, or by naming the only reads that show it.
 */
type RefetchTiming<Input, Output, Failure, F extends WritableFamily> =
  | {
      readonly refetchBy?: undefined;
      readonly refetchKeys?: RefetchKeys<Input, Output, F>;
    }
  | { readonly refetchBy: "settled"; readonly refetchKeys?: never }
  | { readonly refetchBy: "background"; readonly refetchKeys: RefetchKeys<Input, Output, F> }
  | ({
      readonly refetchBy: "background" | "unawaited" | "caller";
      readonly refetchKeys?: never;
    } & (
      | Pick<CachePatches<Input, Output, Failure>, "optimistic">
      | Pick<CachePatches<Input, Output, Failure>, "saved">
    ));

type CommandSpec<Input, Output, Failure extends Error, F extends WritableFamily> = RefetchTiming<
  Input,
  Output,
  Failure,
  F
> &
  Partial<CachePatches<Input, Output, Failure>> & {
    readonly queue?: string;
    readonly name?: string;
    readonly invalidates: readonly [F, ...F[]] | "nothing";
    readonly sentOnce?: (queryClient: QueryClient) => (output: Output | null) => void;
    readonly networkMode?: "always";
    readonly persist: (input: Input) => Promise<Result<Output, Failure>>;
    readonly successTitle?: (input: Input, output: Output) => string | undefined;
    readonly successDescription?: (input: Input, output: Output) => string;
    readonly warningToast?: (input: Input, output: Output) => FailureToast | undefined;
    readonly failureToast?: (input: Input, failure: Failure | null) => FailureToast | undefined;
    readonly failed?: (queryClient: QueryClient, input: Input) => void;
    readonly settled?: (queryClient: QueryClient, input: Input) => void;
  };

const accounts = new WeakMap<QueryClient, object>();

function accountOf(queryClient: QueryClient): object {
  const account = accounts.get(queryClient) ?? {};
  accounts.set(queryClient, account);
  return account;
}

export function forgetWrites(queryClient: QueryClient) {
  accounts.delete(queryClient);
  queryClient.getMutationCache().clear();
}

type Unanswered<Input, Output> = {
  readonly places: Map<object, WriteOptions<Input, Output>["onSaved"]>;
  readonly saving: Saving<Output>;
};

const commandSpec = Symbol("commandSpec");
const unanswered = Symbol("unanswered");

export type Command<Input, Output, Failure extends Error> = {
  readonly [commandSpec]: CommandSpec<Input, Output, Failure, WritableFamily>;
  readonly [unanswered]: WeakMap<object, Map<string, Unanswered<Input, Output>>>;
};

export function defineCommand<Input, Output, Failure extends Error, const F extends WritableFamily>(
  spec: CommandSpec<Input, Output, Failure, F>,
): Command<Input, Output, Failure> {
  return {
    [commandSpec]: spec as CommandSpec<Input, Output, Failure, WritableFamily>,
    [unanswered]: new WeakMap(),
  };
}

type Saved<Output> = Result<Output, WriteFailed>;

export type Saving<Output = unknown> = Promise<Saved<Output>>;

type WriteOptions<Input, Output> = {
  readonly onSaved?: (input: Input, output: Output) => void | Promise<void>;
  readonly onFailed?: (input: Input, failureToast: FailureToast, failure: Error | null) => void;
  readonly mutationKey?: readonly unknown[];
};

async function attempt<Value, Failure>(
  step: () => Promise<Result<Value, Failure>>,
): Promise<Result<Value, Failure | Panic>> {
  try {
    return await step();
  } catch (error) {
    return Result.err(asPanic(error));
  }
}

function familiesOf(spec: {
  readonly invalidates: readonly Family[] | "nothing";
}): readonly Family[] {
  return spec.invalidates === "nothing" ? [] : spec.invalidates;
}

async function runCommand<Input, Output, Failure extends Error>(
  spec: CommandSpec<Input, Output, Failure, WritableFamily>,
  queryClient: QueryClient,
  input: Input,
  { onSaved, onFailed }: WriteOptions<Input, Output>,
  answer?: (output: Output | null) => void,
): Promise<Result<Output, Failure | Panic>> {
  const refetchFamilies = () => invalidateFamilies(queryClient, familiesOf(spec));
  const refetchKeys = (keys: readonly RefetchKey<WritableFamily>[]) =>
    Promise.all(keys.map((filter) => invalidate(queryClient, filter)));
  const refetchSaved = async (output: Output) => {
    const keys = spec.refetchKeys?.(input, output);
    if (keys === undefined) await refetchFamilies();
    else await refetchKeys(keys);
  };

  const account = accountOf(queryClient);
  const patched = await attempt(async () =>
    spec.optimistic ? spec.optimistic(queryClient, input) : Result.ok(null),
  );
  const rollback = patched.isOk() ? patched.value : null;
  const saved = await attempt(async (): Promise<Result<Output, Failure | Panic>> =>
    patched.isErr() ? Result.err(patched.error) : spec.persist(input),
  );
  answer?.(saved.isOk() ? saved.value : null);
  if (accountOf(queryClient) !== account) return saved;
  const written = await attempt(async (): Promise<Result<Output, Failure | Panic>> => {
    if (saved.isErr()) return Result.err(asFailure(saved.error));
    const output = saved.value;
    const successTitle = spec.successTitle?.(input, output);
    if (successTitle !== undefined)
      toast.add({
        type: "success",
        title: successTitle,
        ...(spec.successDescription && { description: spec.successDescription(input, output) }),
      });
    const warning = spec.warningToast?.(input, output);
    if (warning !== undefined) toast.add({ type: "warning", ...warning });
    await onSaved?.(input, output);
    await spec.saved?.(queryClient, input, output);
    if (spec.refetchBy === "background") void refetchSaved(output);
    else if (spec.refetchBy === undefined) await refetchSaved(output);
    return saved;
  });

  try {
    if (written.isErr()) {
      const failure = written.error;
      rollback?.();
      const declared = Panic.is(failure) ? null : failure;
      const failureToast = spec.failureToast?.(input, declared);
      if (failureToast !== undefined) {
        const shown = { ...failureToast, ...(declared === null && { description: DEFECT_TEXT }) };
        if (onFailed) onFailed(input, shown, declared);
        else toast.add({ type: "error", ...shown });
      }
      spec.failed?.(queryClient, input);
    }
  } finally {
    const failedPatch = written.isErr() && spec.optimistic && spec.refetchBy !== "caller";
    try {
      if (spec.refetchBy === "unawaited") void refetchFamilies();
      else if (spec.refetchBy === "settled" || failedPatch) await refetchFamilies();
    } finally {
      spec.settled?.(queryClient, input);
    }
  }
  return written;
}

async function supervise<Output>(
  write: () => Promise<Result<Output, Error>>,
): Promise<Saved<Output>> {
  const settled = await attempt(write);
  return settled.mapError((cause) => {
    if (Panic.is(cause)) reportDefect(cause);
    return new WriteFailed({ cause, message: cause.message });
  });
}

export function runWrite<Input, Output, Failure extends Error>(
  queryClient: QueryClient,
  command: Command<Input, Output, Failure>,
  input: Input,
  options: WriteOptions<Input, Output> = {},
): Saving<Output> {
  return supervise(() => runCommand(command[commandSpec], queryClient, input, options));
}

export function useResourceMutation<Input, Output, Failure extends Error>(
  command: Command<Input, Output, Failure>,
  options: WriteOptions<Input, Output> = {},
) {
  const spec = command[commandSpec];
  const queryClient = useQueryClient();
  const waiting = useRef<{ readonly input: Input; readonly start: () => Saving<Output> }[]>([]);
  const mutation = useMutation({
    ...(spec.name !== undefined && { mutationKey: [spec.name] }),
    ...(options.mutationKey && { mutationKey: options.mutationKey }),
    ...(spec.queue !== undefined && { scope: { id: spec.queue } }),
    ...(spec.networkMode && { networkMode: spec.networkMode }),
    mutationFn: (input: Input): Saving<Output> => {
      const own = waiting.current.find((write) => write.input === input);
      if (!own) return supervise(() => runCommand(spec, queryClient, input, options));
      waiting.current = waiting.current.filter((write) => write !== own);
      return own.start();
    },
  });
  const startAs = (input: Input, start: () => Saving<Output>): Saving<Output> => {
    waiting.current.push({ input, start });
    return mutation.mutateAsync(input);
  };

  return {
    run: (...args: undefined extends Input ? [input?: Input] : [input: Input]): Saving<Output> => {
      const input = args[0] as Input;
      if (!spec.sentOnce) return mutation.mutateAsync(input);
      const key = JSON.stringify(input, (_key, value) =>
        value instanceof Set ? [...value] : value,
      );
      const account = accountOf(queryClient);
      const writes = command[unanswered].get(account) ?? new Map();
      command[unanswered].set(account, writes);
      const same = writes.get(key);
      if (same?.places.has(waiting)) return same.saving;
      if (same) {
        same.places.set(waiting, options.onSaved);
        return startAs(input, () => same.saving);
      }
      const places: Unanswered<Input, Output>["places"] = new Map([[waiting, options.onSaved]]);
      const hear = spec.sentOnce(queryClient);
      const answer = (output: Output | null) => {
        writes.delete(key);
        hear(output);
      };
      const onSaved = async (saved: Input, output: Output) => {
        await Promise.all(Array.from(places.values(), (tell) => tell?.(saved, output)));
      };
      const saving = startAs(input, () =>
        supervise(() => runCommand(spec, queryClient, input, { ...options, onSaved }, answer)),
      );
      writes.set(key, { places, saving });
      return saving;
    },
    isPending: mutation.isPending,
    last: mutation.data,
    reset: mutation.reset,
    pendingInput: mutation.isPending ? mutation.variables : undefined,
  } as const;
}
