import {
  infiniteQueryOptions,
  onlineManager,
  QueryCache,
  QueryClient,
  queryOptions,
  useInfiniteQuery,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { InvalidateQueryFilters, QueryFunctionContext, QueryKey } from "@tanstack/react-query";
import { Panic, Result } from "better-result";
import { useCallback, useRef } from "react";
import { toast } from "@/components/ui/toast";
import type { ToastExtras } from "@/components/ui/toast";
import { asFailure, asPanic, DEFECT_TEXT, reportDefect } from "@/lib/as-panic";
import {
  askAgainDelay,
  EXTRA_ASKS,
  isGatewayStatus,
  isLostConnection,
  tookLong,
} from "@/lib/ask-again";
import { ApiServerError } from "@/lib/errors/api-server-error";
import { WriteFailed } from "@/lib/errors/write-failed";
import { call } from "./api";
import type { EdenAnswer } from "./api";
import { inFamilies } from "./catalog";
import type { Family, PersistedFamily, RootOf, WritableFamily } from "./catalog";

/**
 * The app's one cache. A read defect is reported here, once its query has failed for good, so a
 * retried read reports it once and its log keeps what was thrown.
 */
export function createQueryClient(): QueryClient {
  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error) => {
        if (Panic.is(error)) reportDefect(error);
      },
    }),
  });
}

/** What a read's `error` can be: the failures its load declares, or a defect. */
type ReadFailure<Failure> = Failure | Panic;

/** The failures that took too long to arrive for their read to be asked again. */
const late = new WeakSet<Error>();

/**
 * Runs a load for react-query, which reads a failure only from a throw. A failed Result is thrown
 * as its own error when it is declared. Anything else, and anything the load throws, is a defect:
 * a Panic whose message is the safe text. So a screen shows any read's `error.message`.
 */
async function settle<Value, Failure>(load: () => Promise<Result<Value, Failure>>): Promise<Value> {
  const sentAt = Date.now();
  let result: Result<Value, Failure>;
  try {
    result = await load();
  } catch (error) {
    throw asPanic(error);
  }
  if (result.isOk()) return result.value;
  const failure = asFailure(result.error);
  if (failure instanceof Error && tookLong(sentAt)) late.add(failure);
  throw failure;
}

function gotNoAnswer(error: Error): boolean {
  if (ApiServerError.is(error)) return isGatewayStatus(error.status);
  return !Panic.is(error) && isLostConnection(error.cause);
}

/**
 * For a GET that should show any answer at once, a 500 too, and be asked again only when no answer came. A read
 * without this and without a `retry` keeps react-query's own retries, which follow any failure.
 */
export const asksAgain = {
  retry: (failures: number, error: Error) =>
    failures < EXTRA_ASKS && gotNoAnswer(error) && !late.has(error) && onlineManager.isOnline(),
  retryDelay: askAgainDelay,
};

/**
 * A loader's read is asked again by `asksAgain` once a screen waits for it. With no screen yet it ends, so a hover
 * asks once and a click does not wait for more, and the screen that comes starts the read with its own retries.
 */
const forLoader = <Options extends { readonly queryKey: QueryKey; readonly retry?: unknown }>(
  queryClient: QueryClient,
  options: Options,
) => {
  if (options.retry === false) return options;
  const hasScreen = () =>
    queryClient.getQueryCache().find({ queryKey: options.queryKey })?.isActive() === true;
  return {
    ...options,
    ...asksAgain,
    retry: (failures: number, error: Error) => hasScreen() && asksAgain.retry(failures, error),
  };
};

const prefetch = Symbol("prefetch");

type Preloadable<Input> = {
  readonly [prefetch]: (queryClient: QueryClient, input: Input) => Promise<void>;
};

type InputArg<Input> = undefined extends Input ? [input?: Input] : [input: Input];

/**
 * Loads a read into the cache entry its screen reads, so a route loader can start a page's data
 * before the page renders. It never rejects: a failed preload leaves the failure for the
 * screen's own read to show.
 */
export function preload<Input>(
  queryClient: QueryClient,
  read: Preloadable<Input>,
  ...[input]: InputArg<Input>
): Promise<void> {
  return read[prefetch](queryClient, input as Input);
}

/**
 * What a route loader returns for its page's preloads. A hover waits for them, so the click finds
 * the data cached, and a click during that wait waits with it. A navigation without a hover starts
 * them and renders at once, so the page shows its own loading state. A navigation within the page
 * leaves its reads to the page.
 */
export async function preloadPage(
  cause: "preload" | "enter" | "stay",
  preloads: () => readonly Promise<void>[],
): Promise<void> {
  if (cause === "stay") return;
  const loading = Promise.all(preloads());
  if (cause === "preload") await loading;
}

type PageCursor = { readonly limit: number; readonly offset: number };
type OffsetPage = { readonly items: readonly unknown[]; readonly totalCount: number };

type InfiniteReadSpec<Input, Identity, Page extends OffsetPage> = {
  readonly pageSize: number;
  readonly staleTime?: number;
  readonly failure: string;
  /** The part of the input that changes the result. It becomes the key. */
  readonly identify: (input: Input) => Identity;
  readonly request: (input: Input, cursor: PageCursor) => PromiseLike<EdenAnswer<Page>>;
};

export function infiniteRead<Input, Identity, Page extends OffsetPage>(
  spec: InfiniteReadSpec<Input, Identity, Page>,
): InfiniteReadSpec<Input, Identity, Page> {
  return spec;
}

export function offsetAfterLoaded(lastPage: OffsetPage, allPages: readonly OffsetPage[]) {
  const loadedCount = allPages.reduce((count, page) => count + page.items.length, 0);
  return loadedCount < lastPage.totalCount ? loadedCount : undefined;
}

function stampInfiniteRead<F extends PersistedFamily, Input, Identity, Page extends OffsetPage>(
  family: F,
  view: string,
  spec: InfiniteReadSpec<Input, Identity, Page>,
) {
  const key = (identity: Identity) => ["resource", family, view, identity] as const;
  const options = (input: Input) =>
    infiniteQueryOptions({
      ...(spec.staleTime !== undefined && { staleTime: spec.staleTime }),
      queryKey: key(spec.identify(input)),
      queryFn: ({ pageParam }): Promise<Page> =>
        settle(() =>
          call(spec.request(input, { limit: spec.pageSize, offset: pageParam }), {
            fallback: spec.failure,
            empty: spec.failure,
          }),
        ),
      initialPageParam: 0,
      getNextPageParam: offsetAfterLoaded,
    });
  return {
    key,
    /** A filter that matches every key whose identity contains these fields. */
    partialKey: (identity: Partial<Identity>) => ["resource", family, view, identity] as const,
    options,
    [prefetch]: (queryClient: QueryClient, input: Input) =>
      queryClient.prefetchInfiniteQuery(forLoader(queryClient, options(input))),
  };
}

type InfiniteRead<
  Input,
  Identity,
  Page extends OffsetPage,
  F extends PersistedFamily = PersistedFamily,
> = ReturnType<typeof stampInfiniteRead<F, Input, Identity, Page>>;

/** Each read's key is `["resource", family, <its entry name>, identity]`, so two reads never share a key. */
export function defineResource<
  const F extends PersistedFamily,
  const Reads extends Record<string, InfiniteReadSpec<never, unknown, OffsetPage>>,
>(
  family: F,
  reads: Reads,
): {
  readonly [View in keyof Reads]: Reads[View] extends InfiniteReadSpec<
    infer Input,
    infer Identity,
    infer Page
  >
    ? InfiniteRead<Input, Identity, Page, F>
    : never;
} {
  return Object.fromEntries(
    Object.entries(reads).map(([view, spec]) => [view, stampInfiniteRead(family, view, spec)]),
  ) as never;
}

export function useInfiniteRead<
  F extends PersistedFamily,
  Input,
  Identity,
  Page extends OffsetPage,
>(read: InfiniteRead<Input, Identity, Page, F>, input: Input) {
  return useInfiniteQuery(read.options(input));
}

type ReadCache = {
  readonly staleTime?: number;
  readonly gcTime?: number;
  readonly retry?: false;
  readonly refetchOnWindowFocus?: true;
  readonly refetchInterval?: number;
  readonly refetchIntervalInBackground?: false;
};

type RootedReadSpec<F extends Family, Input, Data, Failure> = Omit<ReadCache, "retry"> & {
  readonly retry?: false | ((failures: number, error: ReadFailure<Failure>) => boolean);
  readonly retryDelay?: typeof askAgainDelay;
  /** A hand-built key under one of the family's cataloged roots, so an Item Refresh and the family's writes refresh it. */
  readonly key: (input: Input) => readonly [RootOf<F>, ...unknown[]];
  /** Its failure is what the screen sees as `error`. */
  readonly load: (
    input: Input,
    context: Pick<QueryFunctionContext, "client" | "signal">,
  ) => Promise<Result<Data, Failure>>;
  /** Shows the previous input's data while this input loads, when it still applies. */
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
      queryClient.prefetchQuery(forLoader(queryClient, options(input))),
  };
}

export type RootedRead<F extends Family, Input, Data, Failure> = ReturnType<
  typeof rootedRead<F, Input, Data, Failure>
>;

type ReadSwitch = { readonly enabled?: boolean };

type ReadArgs<Input> = undefined extends Input
  ? [input?: Input, readSwitch?: ReadSwitch]
  : [input: Input, readSwitch?: ReadSwitch];

/** `error` is the read's declared failure or a defect, and its `message` is the text to show. */
export function useRead<F extends Family, Input, Data, Failure>(
  read: RootedRead<F, Input, Data, Failure>,
  ...[input, readSwitch]: ReadArgs<Input>
) {
  const enabled = readSwitch?.enabled;
  return useQuery({ ...read.options(input as Input), ...(enabled !== undefined && { enabled }) });
}

/** One read per input, for a list whose length changes. Each input shares its read's cache. */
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
  readonly retry?: (failures: number, error: ReadFailure<Failure>) => boolean;
  readonly retryDelay?: typeof askAgainDelay;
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
      queryClient.prefetchInfiniteQuery(forLoader(queryClient, options(input))),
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

/** Refetches one read's query the way an invalidation does, for a retry button. */
export function useInvalidateRead<F extends Family, Input, Data, Failure>(
  read: RootedRead<F, Input, Data, Failure>,
) {
  const queryClient = useQueryClient();
  return useCallback(
    (...[input]: undefined extends Input ? [input?: Input] : [input: Input]) =>
      queryClient.invalidateQueries({ queryKey: read.key(input as Input) }),
    [queryClient, read],
  );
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

/** Refetches every query of these families, the way a write's refetch does. */
export function invalidateFamilies(
  queryClient: QueryClient,
  families: readonly Family[],
): Promise<void> {
  return invalidate(queryClient, { predicate: (query) => inFamilies(query.queryKey, families) });
}

export type Rollback = () => void;

export type FailureToast = {
  /** Toasts with one id show as one: each replaces the one before it. */
  readonly id?: string;
  readonly title: string;
  readonly description?: string;
  /** In milliseconds. 0 keeps it until it is dismissed. */
  readonly timeout?: number;
  readonly data?: ToastExtras;
};

/** A failure toast titled `title` that shows a declared failure's message as its title or under it. */
export function messageAs<Input>(place: "title" | "description", title: (input: Input) => string) {
  return (input: Input, failure: Error | null): FailureToast => {
    if (failure === null) return { title: title(input) };
    if (place === "title") return { title: failure.message };
    return { title: title(input), description: failure.message };
  };
}

export type RefetchKey<F extends WritableFamily> = {
  readonly queryKey: readonly [RootOf<F>, ...unknown[]] | readonly ["resource", F, ...unknown[]];
  readonly exact?: true;
  /** Marks the queries stale without refetching them. */
  readonly refetchType?: "none";
};

type RefetchTiming<Input, Output, F extends WritableFamily> =
  | {
      /**
       * Narrows the refetch after a save to these keys of the invalidated families. When it
       * returns undefined, every invalidated family refetches.
       */
      readonly refetchKeys?: (input: Input, output: Output) => readonly RefetchKey<F>[] | undefined;
      /** `"background"` starts the refetch after a save and lets `run` resolve without it. */
      readonly refetchBy?: "background";
    }
  | {
      /**
       * `"settled"` refetches every invalidated family once the write settles, saved or failed.
       * `"unawaited"` does too, and lets `run` resolve and the write's queue move on without it.
       * `"caller"` leaves it to the caller's `refetch`, like a queue that settles several writes.
       */
      readonly refetchBy: "settled" | "unawaited" | "caller";
      readonly refetchKeys?: never;
    };

type CommandSpec<Input, Output, Failure extends Error, F extends WritableFamily> = RefetchTiming<
  Input,
  Output,
  F
> & {
  readonly queue?: string;
  readonly name?: string;
  /** Families this write can change, or `"nothing"` for one that changes no cached data. */
  readonly invalidates: readonly [F, ...F[]] | "nothing";
  readonly sentOnce?: (queryClient: QueryClient) => (output: Output | null) => void;
  readonly networkMode?: "always";
  /** The write. Its failure is the command's declared failure, and a throw is a defect. */
  readonly persist: (input: Input) => Promise<Result<Output, Failure>>;
  /**
   * Patches the cache before the write and returns what puts it back if the write fails, or null
   * when it patched nothing. Its failure stops the write as a declared failure, and a throw is a
   * defect. A failed write refetches every invalidated family after its rollback, unless its
   * caller refetches.
   */
  readonly optimistic?: (
    queryClient: QueryClient,
    input: Input,
  ) => Promise<Result<Rollback | null, Failure>>;
  /** A success toast's title, or no toast when it returns undefined. */
  readonly successTitle?: (input: Input, output: Output) => string | undefined;
  readonly successDescription?: (input: Input, output: Output) => string;
  /** A warning toast for a write that saved without part of what it was sent, or none. */
  readonly warningToast?: (input: Input, output: Output) => FailureToast | undefined;
  /**
   * The failure toast for a declared failure, or for a defect when `failure` is null. A defect
   * always shows the safe text under its title. A command without one, or one that returns
   * undefined, shows no failure toast.
   */
  readonly failureToast?: (input: Input, failure: Failure | null) => FailureToast | undefined;
  /** Cache patches that run after the write and before the refetch. */
  readonly saved?: (queryClient: QueryClient, input: Input, output: Output) => Promise<void>;
  /** Runs last, once the write saved or failed. */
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

/** Screens cannot reach `persist`, so every write goes through `useResourceMutation`. */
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

/** What every write resolves with. A write never rejects. */
type Saved<Output> = Result<Output, WriteFailed>;

/** What a write handler returns, such as a form's `onSubmit` prop. */
export type Saving<Output = unknown> = Promise<Saved<Output>>;

type WriteOptions<Input, Output> = {
  /** Feedback that needs the screen, like a toast whose action navigates. The write waits for it. */
  readonly onSaved?: (input: Input, output: Output) => void | Promise<void>;
  /**
   * Shows the command's failure toast in place of the runner, such as with an action. `failure` is
   * null for a defect.
   */
  readonly onFailed?: (input: Input, failureToast: FailureToast, failure: Error | null) => void;
  /** Writes that share a key count as one save in progress for `useIsMutating`. */
  readonly mutationKey?: readonly unknown[];
};

/** Runs one step of a write. Whatever it throws is a defect. */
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

/**
 * One write from start to end: the optimistic patch, the write, then the success feedback and
 * refetch, or the rollback, failure toast and failure refetch. A throw in a success step fails
 * the write like a defect in the write itself, and a throw while failing replaces the failure
 * after the refetch and `settled` still run. A write whose account went away does nothing after
 * its answer.
 */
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

/**
 * `run` never rejects. It resolves after the write and every refetch it waits for, and a failure
 * resolves as WriteFailed once the write has told the user. A defect is reported here, once.
 * react-query holds only whether a write is in flight, its input and its last Result.
 */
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
    /** The last write's Result, until the next write starts or `reset` clears it. */
    last: mutation.data,
    reset: mutation.reset,
    pendingInput: mutation.isPending ? mutation.variables : undefined,
    /** Only for a `refetchBy: "caller"` command, after its writes settle. */
    refetch: () => invalidateFamilies(queryClient, familiesOf(spec)),
  } as const;
}
