import { expect, spyOn, test } from "bun:test";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, QueryObserver } from "@tanstack/react-query";
import { Result } from "better-result";
import { createElement } from "react";
import type { ReactNode } from "react";
import {
  defineCommand,
  offsetAfterLoaded,
  preload,
  preloadPage,
  rootedInfiniteRead,
  rootedRead,
  useResourceMutation,
  useRootedInfiniteRead,
} from "./client";
import type { Command } from "./client";
import { orders } from "./resources/orders";
import { wishlist } from "./resources/wishlist";

const persist = async (itemId: string) => Result.ok(itemId);
const failureToast = () => ({ title: "Failed" });
const ITEMS_QUERY = { limit: 10, offset: 0, sort: "createdAt", order: "desc" } as const;

test("the Wishlist's key holds the part of the input that changes the result", () => {
  expect([
    [...wishlist.items.options({ releaseStatus: "all", today: "2026-10-17" }).queryKey],
    [...wishlist.items.options({ releaseStatus: "upcoming", today: "2026-10-17" }).queryKey],
  ]).toEqual([
    ["wishlist", "items", { releaseStatus: "all" }],
    ["wishlist", "items", { releaseStatus: "upcoming", today: "2026-10-17" }],
  ]);
});

test("a write must name the cataloged families it refreshes", () => {
  defineCommand({ invalidates: ["wishlist"], persist, failureToast });

  // @ts-expect-error -- a write declares the families it refreshes.
  defineCommand({ persist, failureToast });

  // @ts-expect-error -- a write refreshes at least one family.
  defineCommand({ invalidates: [], persist, failureToast });

  // @ts-expect-error -- only cataloged families exist.
  defineCommand({ invalidates: ["wishlists"], persist, failureToast });

  defineCommand({ invalidates: ["usernameAvailability"], persist, failureToast });

  defineCommand({ invalidates: "nothing", persist });

  // @ts-expect-error -- a write answers a Result, so its failure cannot be a bare rejection.
  defineCommand({ invalidates: ["wishlist"], persist: async (itemId: string) => itemId });

  // @ts-expect-error -- the dated views need the day they were read on.
  wishlist.items.key({ releaseStatus: "upcoming" });

  // @ts-expect-error -- every read takes the whole request input.
  wishlist.items.options({ releaseStatus: "all" });
});

test("a rooted read keeps its family's hand-built key", () => {
  expect([...orders.items.options({ orderId: "od-1", query: ITEMS_QUERY }).queryKey]).toEqual([
    "orderItems",
    "od-1",
    "page",
    ITEMS_QUERY,
  ]);

  const load = async () => Result.ok(null);
  rootedRead("orders", { key: (orderId: string) => ["order", orderId] as const, load });

  const bareLoad = async () => null;
  // @ts-expect-error -- a read answers a Result, so its failure cannot be a bare rejection.
  rootedRead("orders", { key: (orderId: string) => ["order", orderId] as const, load: bareLoad });

  // @ts-expect-error -- a read's key root is one of its family's cataloged roots, so an Item Refresh refreshes it.
  rootedRead("collection", { key: (orderId: string) => ["order", orderId] as const, load });

  // @ts-expect-error -- an uncataloged root would never refresh.
  rootedRead("orders", { key: (orderId: string) => ["orderz", orderId] as const, load });
});

test("an infinite read shows its last pages while another input loads, with what a save wrote into them", async () => {
  const queryClient = new QueryClient();
  const answers = Promise.withResolvers<undefined>();
  const read = rootedInfiniteRead("trash", {
    key: (search: string) => ["trash", search] as const,
    loadPage: async (search, offset) => {
      if (search === "new") await answers.promise;
      return Result.ok({ items: [`${search} ${offset}`], totalCount: 2 });
    },
    nextOffset: offsetAfterLoaded,
    keepPrevious: () => true,
  });
  const { result, rerender } = renderHook(({ search }) => useRootedInfiniteRead(read, search), {
    initialProps: { search: "old" },
    wrapper: ({ children }: { readonly children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  const shown = () => result.current.data?.pages.flatMap(({ items }) => items);
  await waitFor(() => expect(shown()).toEqual(["old 0"]));
  await act(() => result.current.fetchNextPage());
  await waitFor(() => expect(shown()).toEqual(["old 0", "old 1"]));

  rerender({ search: "new" });
  expect(shown()).toEqual(["old 0", "old 1"]);
  expect(result.current.hasNextPage).toBe(false);

  queryClient.setQueryData(read.key("old"), {
    pages: [{ items: ["saved"], totalCount: 1 }],
    pageParams: [0],
  });
  rerender({ search: "new" });
  expect(shown()).toEqual(["saved"]);

  await act(async () => answers.resolve());
  await waitFor(() => expect(shown()).toEqual(["new 0"]));
  queryClient.clear();
});

test("a write refetches only keys of the families it names, at one time", () => {
  defineCommand({
    invalidates: ["lists"],
    refetchKeys: () => [{ queryKey: ["lists", "overview"], exact: true }],
    persist,
  });

  defineCommand({
    invalidates: ["lists"],
    // @ts-expect-error -- a narrowed refetch stays inside the families the write names.
    refetchKeys: () => [{ queryKey: ["orders"] }],
    persist,
  });

  defineCommand({
    invalidates: ["orders"],
    refetchBy: "settled",
    // @ts-expect-error -- a write that refetches once it settles refetches every family it names.
    refetchKeys: () => [{ queryKey: ["orders"] }],
    persist,
  });
});

test("a preload fills the cache entry its screen reads and resolves even when the read fails", async () => {
  const queryClient = new QueryClient();
  const read = rootedRead("dashboard", {
    key: (month: string) => ["dashboard", month] as const,
    load: async (month: string) =>
      month === "2026-11"
        ? Result.ok({ month })
        : Result.err(new Error("The server didn't answer.")),
  });

  await preload(queryClient, read, "2026-11");
  expect(queryClient.getQueryData(read.key("2026-11"))).toEqual({ month: "2026-11" });

  expect(await preload(queryClient, read, "2026-12")).toBeUndefined();
  expect(queryClient.getQueryState(read.key("2026-12"))?.status).toBe("error");
});

test("a route waits for its preloads on a hover, starts them on a navigation and leaves a navigation within the page to the page", async () => {
  let finishLoad = () => {};
  const load = new Promise<void>((resolve) => {
    finishLoad = resolve;
  });
  const started: string[] = [];
  const preloads = (cause: string) => () => {
    started.push(cause);
    return [load];
  };

  let hoverSettled = false;
  const hover = preloadPage("preload", preloads("preload")).then(() => {
    hoverSettled = true;
  });
  await preloadPage("enter", preloads("enter"));
  await preloadPage("stay", preloads("stay"));
  expect(started).toEqual(["preload", "enter"]);
  expect(hoverSettled, "a hover waits for its reads").toBe(false);
  finishLoad();
  await hover;
  expect(hoverSettled).toBe(true);
});

type Flags = { readonly c1: boolean; readonly c2: boolean };
type Flag = keyof Flags;
const FLAGS_KEY = ["lists", "flags"] as const;

function flagServer() {
  let server: Flags = { c1: false, c2: false };
  const held: ((outcome: "saved" | "failed") => void)[] = [];
  const queryClient = new QueryClient();
  new QueryObserver(queryClient, {
    queryKey: FLAGS_KEY,
    queryFn: async () => server,
  }).subscribe(() => {});
  return {
    queryClient,
    held,
    shown: () => queryClient.getQueryData<Flags>(FLAGS_KEY),
    server: () => server,
    persist: async (flag: Flag): Promise<Result<null, Error>> => {
      const outcome = await new Promise<"saved" | "failed">((resolve) => {
        held.push(resolve);
      });
      if (outcome === "failed") return Result.err(new Error("The server refused the write."));
      server = { ...server, [flag]: true };
      return Result.ok(null);
    },
    patch: async (client: QueryClient, flag: Flag) => {
      await client.cancelQueries({ queryKey: FLAGS_KEY, exact: true });
      const previous = client.getQueryData<Flags>(FLAGS_KEY);
      client.setQueryData<Flags>(FLAGS_KEY, (old) => old && { ...old, [flag]: true });
      return Result.ok(() => {
        client.setQueryData(FLAGS_KEY, previous);
      });
    },
    writer: <Failure extends Error>(command: Command<Flag, null, Failure>) =>
      renderHook(() => useResourceMutation(command), {
        wrapper: ({ children }: { readonly children: ReactNode }) =>
          createElement(QueryClientProvider, { client: queryClient }, children),
      }).result,
  };
}

async function failBoth(
  flags: ReturnType<typeof flagServer>,
  run: (flag: Flag) => Promise<Result<null, Error>>,
) {
  await waitFor(() => expect(flags.shown()).toEqual({ c1: false, c2: false }));
  let both: Promise<Result<null, Error>[]> = Promise.resolve([]);
  act(() => {
    both = Promise.all([run("c1"), run("c2")]);
  });
  await waitFor(() => expect(flags.held).toHaveLength(2));
  let saved: Result<null, Error>[] = [];
  await act(async () => {
    flags.held[0]?.("failed");
    flags.held[1]?.("failed");
    saved = await both;
  });
  return saved.map((result) => (result.isOk() ? "saved" : "failed"));
}

test("two optimistic writes that overlap and both fail leave what the server has", async () => {
  const flags = flagServer();
  const writer = flags.writer(
    defineCommand({ invalidates: ["lists"], persist: flags.persist, optimistic: flags.patch }),
  );

  const saved = await failBoth(flags, (flag) => writer.current.run(flag));

  expect({ saved, shown: flags.shown() }).toEqual({
    saved: ["failed", "failed"],
    shown: flags.server(),
  });
});

test("an optimistic patch that throws halfway leaves what the server has", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const flags = flagServer();
  const writer = flags.writer(
    defineCommand({
      invalidates: ["lists"],
      persist: flags.persist,
      optimistic: async (client: QueryClient, flag: Flag) => {
        client.setQueryData<Flags>(FLAGS_KEY, (old) => old && { ...old, [flag]: true });
        throw new Error("The patch broke halfway.");
      },
    }),
  );
  await waitFor(() => expect(flags.shown()).toEqual({ c1: false, c2: false }));

  let saved: Result<null, Error> = Result.ok(null);
  await act(async () => {
    saved = await writer.current.run("c1");
  });
  quiet.mockRestore();

  expect({ failed: saved.isErr(), shown: flags.shown() }).toEqual({
    failed: true,
    shown: flags.server(),
  });
});

test("a failure toast that throws still refetches and settles each write", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const flags = flagServer();
  const settled: Flag[] = [];
  const writer = flags.writer(
    defineCommand({
      invalidates: ["lists"],
      refetchBy: "settled",
      persist: flags.persist,
      optimistic: flags.patch,
      failureToast: () => {
        throw new Error("The toast broke.");
      },
      settled: (_client: QueryClient, flag: Flag) => {
        settled.push(flag);
      },
    }),
  );

  const saved = await failBoth(flags, (flag) => writer.current.run(flag));
  quiet.mockRestore();

  expect({ saved, shown: flags.shown(), settled: settled.toSorted() }).toEqual({
    saved: ["failed", "failed"],
    shown: flags.server(),
    settled: ["c1", "c2"],
  });
});

test("a failure refetch that throws still settles the write", async () => {
  const quiet = spyOn(console, "error").mockImplementation(() => {});
  const flags = flagServer();
  const settled: Flag[] = [];
  const writer = flags.writer(
    defineCommand({
      invalidates: ["lists"],
      persist: flags.persist,
      optimistic: flags.patch,
      settled: (_client: QueryClient, flag: Flag) => {
        settled.push(flag);
      },
    }),
  );
  await waitFor(() => expect(flags.shown()).toEqual({ c1: false, c2: false }));
  const stopBreaking = flags.queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "invalidate")
      throw new Error("A cache listener broke.");
  });

  let saving: Promise<Result<null, Error>> = Promise.resolve(Result.ok(null));
  act(() => {
    saving = writer.current.run("c1");
  });
  await waitFor(() => expect(flags.held).toHaveLength(1));
  let saved: Result<null, Error> = Result.ok(null);
  await act(async () => {
    flags.held[0]?.("failed");
    saved = await saving;
  });
  stopBreaking();
  quiet.mockRestore();

  expect({ failed: saved.isErr(), settled }).toEqual({ failed: true, settled: ["c1"] });
});

test("a write's refetch drops the answer of a load still running, unless its screen alone starts it", async () => {
  const queryClient = new QueryClient();
  const loads: { readonly month: string; readonly answer: (text: string) => void }[] = [];
  const read = rootedRead("dashboard", {
    key: (month: string) => ["dashboard", month] as const,
    load: (month: string) =>
      new Promise<Result<string, never>>((resolve) => {
        loads.push({ month, answer: (text) => resolve(Result.ok(text)) });
      }),
  });
  const observe = (month: string, enabled: boolean) => {
    const observer = new QueryObserver(queryClient, { ...read.options(month), enabled });
    return { observer, stop: observer.subscribe(() => {}) };
  };
  const shown = observe("2026-10", true);
  const startedByScreen = observe("2026-11", false);
  void startedByScreen.observer.refetch();
  const left = observe("2026-12", true);
  left.stop();
  expect(loads.map(({ month }) => month)).toEqual(["2026-10", "2026-11", "2026-12"]);

  const write = defineCommand({ invalidates: ["dashboard"], refetchBy: "unawaited", persist });
  const { result } = renderHook(() => useResourceMutation(write), {
    wrapper: ({ children }: { readonly children: ReactNode }) =>
      createElement(QueryClientProvider, { client: queryClient }, children),
  });
  await act(() => result.current.run("item"));
  expect(loads.map(({ month }) => month)).toEqual(["2026-10", "2026-11", "2026-12", "2026-10"]);

  for (const { answer } of loads.slice(0, 3)) answer("read before the write");
  loads[3]?.answer("read after it");
  await Bun.sleep(0);
  const cached = (month: string) => queryClient.getQueryData<string>(read.key(month));
  expect(cached("2026-10")).toBe("read after it");
  expect(cached("2026-11")).toBe("read before the write");
  expect(cached("2026-12")).toBeUndefined();
  shown.stop();
  startedByScreen.stop();
});
