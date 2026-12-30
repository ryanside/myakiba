import type { ItemFailure, ItemPage, PortPicture, RunEvent } from "@myakiba/mfc/bridge";
import { mfcItemId } from "@myakiba/mfc/page";
import type { MfcItemId } from "@myakiba/mfc/page";
import { Err, Panic, Result } from "better-result";
import type { Clock } from "../lib/clock";
import type {
  CollectedPage,
  CollectorFailure,
  PageCollectFailure,
  PageRequest,
  PictureFailure,
} from "../lib/collect";
import { CollectorAnswerInvalid } from "../lib/errors/collector-answer-invalid";
import { CollectorInjectionFailed } from "../lib/errors/collector-injection-failed";
import { MfcPageFetchFailed } from "../lib/errors/mfc-page-fetch-failed";
import { PictureFetchFailed } from "../lib/errors/picture-fetch-failed";
import { SessionStorageUnavailable } from "../lib/errors/session-storage-unavailable";
import { summarize } from "../lib/errors/summary";
import { createFetcher } from "../lib/fetcher";
import type { Fetcher } from "../lib/fetcher";
import type { Origins } from "../lib/origins";
import type { OwnedTab } from "../lib/owned-tab";
import type { PickArea } from "../lib/picks";
import { pictureToRead } from "../lib/picture";
import { approximateStoredBytes } from "../lib/stored-bytes";
import type { Stored } from "../lib/stored-bytes";
import type { Tab, TabsApi, WindowsApi } from "../lib/tabs";
import type { Requester, RunKey, TabContext } from "../lib/queue";
import type { SessionValue } from "../lib/session-value";
import { OPEN_THROTTLE } from "../lib/throttle";
import type { ThrottleState } from "../lib/throttle";

export const ORIGINS: Origins = {
  web: "http://myakiba.test",
  mfc: "http://mfc.test",
  mfcStatic: "http://static.mfc.test",
};

/** The manifest's host permissions. The browser hides the URL and title of a page anywhere else. */
const HOST_ORIGINS = new Set([ORIGINS.mfc, ORIGINS.mfcStatic]);

const NORMAL: TabContext = { incognito: false, cookieStoreId: null };
export const INCOGNITO: TabContext = { incognito: true, cookieStoreId: null };
export const OTHER_WINDOW = 3;

export function itemId(value: number): MfcItemId {
  const id = mfcItemId(value);
  if (id === null) throw new Error(`${value} is not an MFC item id`);
  return id;
}

async function flushMicrotasks(rounds: number): Promise<void> {
  for (let round = 0; round < rounds; round++) {
    await new Promise((resolve) => {
      setImmediate(resolve);
    });
  }
}

export type FakeClock = Clock & {
  readonly runUntil: (done: () => boolean) => Promise<void>;
  readonly runUntilIdle: () => Promise<void>;
};

export function fakeClock(start = 1_000_000): FakeClock {
  let now = start;
  let timers: { at: number; fire: () => void }[] = [];

  function fireNext(): boolean {
    const [next] = timers.toSorted((a, b) => a.at - b.at);
    if (!next) return false;
    timers = timers.filter((timer) => timer !== next);
    now = Math.max(now, next.at);
    next.fire();
    return true;
  }

  return {
    now: () => now,
    sleep: (ms, signal) =>
      new Promise((resolve) => {
        if (signal?.aborted) {
          resolve();
          return;
        }
        const timer = { at: now + ms, fire: () => resolve() };
        timers.push(timer);
        signal?.addEventListener("abort", () => {
          timers = timers.filter((other) => other !== timer);
          resolve();
        });
      }),
    async runUntil(done) {
      for (let step = 0; step < 100_000; step++) {
        await flushMicrotasks(100);
        if (done()) return;
        if (!fireNext()) throw new Error("nothing left to run, and the condition never held");
      }
      throw new Error("the condition never held");
    },
    async runUntilIdle() {
      for (let step = 0; step < 100_000; step++) {
        await flushMicrotasks(100);
        if (!fireNext()) return;
      }
      throw new Error("the clock never went idle");
    },
  };
}

export async function advance(clock: FakeClock, ms: number): Promise<void> {
  const until = clock.now() + ms;
  const waited = clock.sleep(ms);
  await clock.runUntil(() => clock.now() >= until);
  await waited;
}

export function memoryValue<T>(initial: T): SessionValue<T> & { readonly peek: () => T } {
  let value = initial;
  const later = () =>
    new Promise((resolve) => {
      setImmediate(resolve);
    });
  return {
    load: async () => {
      await later();
      return Result.ok(value);
    },
    save: async (next) => {
      await later();
      value = next;
      return Result.ok();
    },
    peek: () => value,
  };
}

export async function ok<T, E>(pending: Promise<Result<T, E>>): Promise<T> {
  const result = await pending;
  return result.unwrap();
}

export function fakeStorageArea(quotaBytes = Number.POSITIVE_INFINITY) {
  const items = new Map<string, Stored>();
  const refused = new Set<"set" | "remove">();
  let readsFail = false;
  const refuseOnce = (op: "set" | "remove") => {
    if (refused.delete(op)) throw new Error(`storage ${op} failed`);
  };
  const later = () =>
    new Promise((resolve) => {
      setImmediate(resolve);
    });
  const size = (entries: Iterable<[string, Stored]>) =>
    [...entries].reduce((sum, [key, value]) => sum + approximateStoredBytes(key, value), 0);
  const area: PickArea = {
    get: async (keys) => {
      await later();
      if (readsFail) throw new Error("storage get failed");
      return Object.fromEntries(
        (keys ?? [...items.keys()])
          .filter((key) => items.has(key))
          .map((key) => [key, structuredClone(items.get(key))]),
      );
    },
    set: async (written) => {
      await later();
      refuseOnce("set");
      const next = new Map([...items, ...Object.entries(written)]);
      if (size(next) > quotaBytes) throw new Error("Resource::kQuotaBytes quota exceeded");
      for (const [key, value] of Object.entries(written)) items.set(key, structuredClone(value));
    },
    remove: async (keys) => {
      await later();
      refuseOnce("remove");
      for (const key of keys) items.delete(key);
    },
  };
  return {
    area,
    keys: () => [...items.keys()].toSorted(),
    bytes: () => size(items),
    refuse: (op: "set" | "remove") => {
      refused.add(op);
    },
    breakReads: () => {
      readsFail = true;
    },
    put: (key: string, value: Stored) => {
      items.set(key, value);
    },
  };
}

type FakeTab = {
  id: number;
  windowId: number;
  url: string;
  previousUrl: string;
  destination: string;
  title: string;
  completesAt: number;
  idlePolls: number;
  active: boolean;
  incognito: boolean;
  cookieStoreId?: string;
};

export type Load = {
  readonly tabId: number;
  readonly url: string;
  readonly at: number;
  readonly byUser: boolean;
  readonly within?: Load;
  endedAt: number | null;
};

export function tooClose(loads: readonly Load[], gapMs: number) {
  const tooSoon: { readonly after: Load; readonly load: Load }[] = [];
  let latest: Load | null = null;
  for (const load of loads) {
    const continues =
      load.within !== undefined &&
      load.within === latest &&
      load.at >= (latest.endedAt ?? Infinity);
    if (latest && !load.byUser && !continues && load.at - (latest.endedAt ?? Infinity) < gapMs) {
      tooSoon.push({ after: latest, load });
    }
    if (!latest || (load.endedAt ?? Infinity) > (latest.endedAt ?? Infinity)) latest = load;
  }
  return tooSoon;
}

const WINDOWS = new Map([
  [1, NORMAL],
  [2, INCOGNITO],
  [OTHER_WINDOW, NORMAL],
]);

export type CommitStyle = "shows-pending-url" | "shows-old-url" | "completes-on-old-url-first";

export const COMMIT_STYLES: readonly (readonly [string, CommitStyle | undefined])[] = [
  ["at once", undefined],
  ["Chrome-style", "shows-pending-url"],
  ["Firefox-style", "shows-old-url"],
  ["Firefox-style, complete before it starts", "completes-on-old-url-first"],
];

const IDLE_POLLS = 3;
const DRAGGING = "Tabs cannot be edited right now (user may be dragging a tab).";

const MFC_ORIGINS = new Set([
  ...HOST_ORIGINS,
  "https://myfigurecollection.net",
  "https://static.myfigurecollection.net",
]);

function onMfc(url: string): boolean {
  const origin = URL.parse(url)?.origin;
  return origin !== undefined && MFC_ORIGINS.has(origin);
}

function readable(url: string): boolean {
  const origin = URL.parse(url)?.origin;
  return origin !== undefined && HOST_ORIGINS.has(origin);
}

/** Activating a tab runs the onActivated listener before the call returns, as Chrome does. */
function fakeTabs(
  clock: Clock,
  options: {
    readonly activated: Fetcher["noteTabActivated"];
    readonly navigationMs: () => number;
    readonly created: (tabId: number) => void;
    readonly deferNavigationCommit: CommitStyle | undefined;
    readonly redirect: ((url: string) => string | undefined) | undefined;
    readonly dropsNavigation: ((url: string) => boolean) | undefined;
  },
) {
  const tabs = new Map<number, FakeTab>();
  const removed = new Map<number, PromiseWithResolvers<null>>();
  const dragged = new Set<number>();
  const log: string[] = [];
  const loads: Load[] = [];
  const focused: number[] = [];
  const shownByExtension: number[] = [];
  let nextId = 100;
  const showsPending =
    options.deferNavigationCommit === undefined ||
    options.deferNavigationCommit === "shows-pending-url";

  function status(tab: FakeTab): string {
    return clock.now() >= tab.completesAt ? "complete" : "loading";
  }

  function seen(tab: FakeTab): Tab {
    const { id, windowId, active, incognito, cookieStoreId } = tab;
    const shown: Tab = { id, windowId, active, incognito };
    return cookieStoreId === undefined ? shown : { ...shown, cookieStoreId };
  }

  function view(tab: FakeTab): Tab {
    const loading = clock.now() < tab.completesAt;
    const style = loading ? options.deferNavigationCommit : undefined;
    const shown = style === undefined ? tab.url : tab.previousUrl;
    let shownTab: Tab = { ...seen(tab), status: loading ? "loading" : "complete" };
    if (readable(shown)) shownTab = { ...shownTab, url: shown, title: tab.title };
    if (style === "shows-pending-url" && readable(tab.destination)) {
      shownTab = { ...shownTab, pendingUrl: tab.destination };
    }
    return shownTab;
  }

  function idleView(tab: FakeTab): Tab {
    const idle: Tab = { ...seen(tab), status: "complete" };
    return readable(tab.previousUrl) ? { ...idle, url: tab.previousUrl } : idle;
  }

  function viewBeforeCommit(tab: FakeTab): Tab {
    let answer: Tab = { ...seen(tab), status: "loading" };
    if (readable(tab.previousUrl)) answer = { ...answer, url: tab.previousUrl };
    if (showsPending && readable(tab.destination)) {
      answer = { ...answer, pendingUrl: tab.destination };
    }
    return answer;
  }

  function activate(tabId: number): void {
    const tab = tabs.get(tabId);
    if (!tab || tab.active) return;
    for (const other of tabs.values()) {
      if (other.windowId === tab.windowId) other.active = false;
    }
    tab.active = true;
    void options.activated(tabId);
  }

  function stopLoading(tabId: number): void {
    for (const running of loads) {
      if (running.tabId === tabId && (running.endedAt ?? Infinity) > clock.now()) {
        running.endedAt = clock.now();
      }
    }
  }

  function load(tab: FakeTab, url: string, loadMs: number, title = url, byUser = false): void {
    const previousUrl = status(tab) === "complete" ? tab.url : tab.previousUrl;
    stopLoading(tab.id);
    const at = clock.now();
    const destination = options.redirect?.(url) ?? url;
    const dropped = options.dropsNavigation?.(url) === true;
    Object.assign(tab, {
      previousUrl,
      destination,
      url: dropped ? previousUrl : destination,
      title: dropped ? tab.title : title,
      completesAt: at + loadMs,
      idlePolls:
        options.deferNavigationCommit === "completes-on-old-url-first" && !byUser ? IDLE_POLLS : 0,
    });
    loads.push({ tabId: tab.id, url, at, byUser, endedAt: at + loadMs });
  }

  function add(url: string, windowId: number, cookieStoreId?: string): FakeTab {
    const context = WINDOWS.get(windowId);
    if (!context) throw new Error(`No window with id: ${windowId}`);
    const tab: FakeTab = {
      id: nextId++,
      windowId,
      url,
      previousUrl: url,
      destination: url,
      title: url,
      completesAt: clock.now(),
      idlePolls: 0,
      active: false,
      incognito: context.incognito,
    };
    if (cookieStoreId !== undefined) tab.cookieStoreId = cookieStoreId;
    tabs.set(tab.id, tab);
    return tab;
  }

  function vanish(tabId: number): void {
    tabs.delete(tabId);
    stopLoading(tabId);
    removed.get(tabId)?.resolve(null);
  }

  const api: TabsApi = {
    async get(tabId) {
      const tab = tabs.get(tabId);
      if (!tab) throw new Error(`No tab with id: ${tabId}`);
      if (tab.idlePolls === 0) return view(tab);
      tab.idlePolls -= 1;
      return idleView(tab);
    },
    async query({ url }) {
      const prefix = url.replace(/\*$/, "");
      return [...tabs.values()]
        .filter((tab) => status(tab) === "complete" && tab.url.startsWith(prefix))
        .map(view);
    },
    async create({ url, active, windowId = 1, cookieStoreId }) {
      const tab = add("about:blank", windowId, cookieStoreId);
      log.push(`create ${active ? "active" : "inactive"} ${url}`);
      load(tab, url, options.navigationMs());
      const answer = viewBeforeCommit(tab);
      if (active) activate(tab.id);
      options.created(tab.id);
      return answer;
    },
    async update(tabId, { url, active }) {
      const tab = tabs.get(tabId);
      if (!tab) throw new Error(`No tab with id: ${tabId}`);
      if (active && dragged.size > 0) throw new Error(DRAGGING);
      if (url !== undefined) load(tab, url, options.navigationMs());
      const answer = url === undefined ? view(tab) : viewBeforeCommit(tab);
      log.push(`update ${tabId}${url === undefined ? "" : ` ${url}`}${active ? " active" : ""}`);
      if (active) {
        shownByExtension.push(tabId);
        activate(tabId);
      }
      return answer;
    },
    async remove(tabId) {
      if (dragged.size > 0) throw new Error(DRAGGING);
      log.push(`remove ${tabId}`);
      vanish(tabId);
    },
  };

  const windows: WindowsApi = {
    update: async (windowId) => {
      focused.push(windowId);
      return { id: windowId };
    },
  };

  return {
    api,
    windows,
    log,
    loads,
    focused,
    shownByExtension,
    open(url: string, placement: { windowId?: number; cookieStoreId?: string } = {}): number {
      return add(url, placement.windowId ?? 1, placement.cookieStoreId).id;
    },
    set(tabId: number, change: Partial<Omit<FakeTab, "completesAt">>): void {
      const tab = tabs.get(tabId);
      if (tab) Object.assign(tab, change);
    },
    navigate(tabId: number, change: { url?: string; title: string; loadMs?: number }): void {
      const tab = tabs.get(tabId);
      if (tab) load(tab, change.url ?? tab.url, change.loadMs ?? 0, change.title, true);
    },
    activate,
    vanish,
    drag(tabId: number, dragging: boolean): void {
      if (dragging) dragged.add(tabId);
      else dragged.delete(tabId);
    },
    closed(tabId: number): Promise<null> {
      const closing = removed.get(tabId) ?? Promise.withResolvers<null>();
      removed.set(tabId, closing);
      if (!tabs.has(tabId)) closing.resolve(null);
      return closing.promise;
    },
    get: (tabId: number): FakeTab | undefined => tabs.get(tabId),
    ids: () => [...tabs.keys()],
    has: (tabId: number) => tabs.has(tabId),
    find: (url: string): number | undefined =>
      [...tabs.values()].find((tab) => tab.url === url)?.id,
  };
}

export function itemPage(id: number, picture: "gated" | "public" | null = null): string {
  const pictureUrl =
    picture === "gated"
      ? `https://myfigurecollection.net/?_tb=commit&amp;commit=nsp&amp;objectType=item&amp;objectId=${id}&amp;size=1`
      : `https://static.myfigurecollection.net/upload/items/1/${id}.jpg`;
  return [
    `<html><head><title>Item ${id}</title>`,
    `<link rel="canonical" href="https://myfigurecollection.net/item/${id}">`,
    picture ? `<meta property="og:image" content="${pictureUrl}">` : "",
    `</head><body><div class="tbx-menu user-menu"></div><h1 class="title">Item ${id}</h1></body></html>`,
  ].join("");
}

export function notFoundPage(signedIn: boolean): string {
  const menu = signedIn
    ? '<div class="tbx-menu user-menu"></div>'
    : '<div class="tbx-menu user-menu"><a class="handle" href="/session/signin/"><span class="username desktop">Guest</span></a></div>';
  return `<html><head><title>MyFigureCollection.net</title></head><body>${menu}<p>The page you requested was not found.</p></body></html>`;
}

export const CHALLENGE_PAGE = "<html><head><title>Just a moment...</title></head></html>";

export function injectionFailed(tabId: number, message: string): PageAnswer {
  return Result.err(
    new CollectorInjectionFailed({ tabId, kind: "page", cause: new Error(message) }),
  );
}

export function answerInvalid(tabId: number): PageAnswer {
  return Result.err(new CollectorAnswerInvalid({ tabId, kind: "page", issues: [] }));
}

export function pageFetchFailed(id: MfcItemId, name: string, message: string): PageAnswer {
  return Result.err(new MfcPageFetchFailed({ mfcItemId: id, cause: { name, message } }));
}

export function page(html: string, overrides: Partial<CollectedPage> = {}): CollectedPage {
  return { status: 200, cfMitigated: null, retryAfter: null, html, ...overrides };
}

type CollectCall = PageRequest & {
  readonly tabId: number;
  readonly tab: Readonly<FakeTab> | undefined;
  readonly at: number;
  readonly signal: AbortSignal;
  endedAt: number | null;
};

type Worker = { readonly fetcher: Fetcher; readonly stop: () => void };

function mortal(alive: () => boolean) {
  const never = new Promise<never>(() => {});
  return <Args extends unknown[], R>(call: (...args: Args) => Promise<R>) =>
    async (...args: Args): Promise<R> => {
      if (!alive()) return never;
      let result: R;
      try {
        result = await call(...args);
      } catch (error) {
        if (alive()) throw error;
        return never;
      }
      return alive() ? result : never;
    };
}

function mortalValue<T>(value: SessionValue<T>, wrap: ReturnType<typeof mortal>): SessionValue<T> {
  return { load: wrap(value.load), save: wrap(value.save) };
}

export type PictureAnswer =
  | PortPicture
  | null
  | Err<PortPicture | null, PictureFailure | CollectorFailure>;

export type PageAnswer = CollectedPage | Err<CollectedPage, PageCollectFailure>;

export type BrowserCall = "storage" | "tabs" | "network";

export function fakeExtension(options: {
  readonly pages: (
    request: PageRequest,
    signal: AbortSignal,
    tabId: number,
  ) => PageAnswer | Promise<PageAnswer>;
  readonly clock?: FakeClock;
  readonly throttleState?: SessionValue<ThrottleState>;
  readonly ownedTab?: SessionValue<OwnedTab>;
  readonly ownedPictureTab?: SessionValue<OwnedTab>;
  readonly navigationMs?: () => number;
  readonly onTabCreated?: (tabId: number) => void;
  readonly deferNavigationCommit?: CommitStyle | undefined;
  readonly redirect?: (url: string) => string | undefined;
  readonly dropsNavigation?: (url: string) => boolean;
  readonly gatedPicture?: (url: string, signal: AbortSignal) => Promise<PictureAnswer>;
  readonly publicPicture?: (url: URL, signal: AbortSignal) => Promise<PictureAnswer>;
  readonly onTabsAnswer?: () => void;
  /** Asked before each call the worker makes. A call it answers true for fails the way the browser's own would. */
  readonly fails?: (call: BrowserCall) => boolean;
}) {
  const clock = options.clock ?? fakeClock();
  const throttleState = options.throttleState ?? memoryValue(OPEN_THROTTLE);
  const ownedTab = options.ownedTab ?? memoryValue<OwnedTab>(null);
  const ownedPictureTab = options.ownedPictureTab ?? memoryValue<OwnedTab>(null);
  const tabs = fakeTabs(clock, {
    activated: (tabId) => worker.fetcher.noteTabActivated(tabId),
    navigationMs: options.navigationMs ?? (() => 0),
    created: (tabId) => options.onTabCreated?.(tabId),
    deferNavigationCommit: options.deferNavigationCommit,
    redirect: options.redirect,
    dropsNavigation: options.dropsNavigation,
  });
  const myakiba: Requester = { tabId: tabs.open(`${ORIGINS.web}/sync`), context: NORMAL };
  const calls: CollectCall[] = [];
  const pictureUrls: string[] = [];
  const publicPictureCalls: {
    readonly tabId: number;
    readonly signal: AbortSignal;
    readonly tab: Readonly<FakeTab> | undefined;
  }[] = [];
  const pictureReads: Load[] = [];

  async function collectPage(tabId: number, request: PageRequest, signal: AbortSignal) {
    const tab = tabs.get(tabId);
    const call: CollectCall = {
      ...request,
      tabId,
      tab: tab && { ...tab },
      at: clock.now(),
      signal,
      endedAt: null,
    };
    calls.push(call);
    try {
      const answer = await options.pages(request, signal, tabId);
      return answer instanceof Err ? answer : Result.ok(answer);
    } finally {
      call.endedAt = clock.now();
    }
  }

  async function readIn(
    read: Load,
    signal: AbortSignal,
    answer: () => Promise<PictureAnswer>,
  ): Promise<Result<PortPicture | null, PictureFailure | CollectorFailure>> {
    pictureReads.push(read);
    const stopped = Promise.withResolvers<null>();
    signal.addEventListener("abort", () => stopped.resolve(null), { once: true });
    try {
      const picture = await Promise.race([answer(), stopped.promise, tabs.closed(read.tabId)]);
      return picture instanceof Err ? picture : Result.ok(picture);
    } catch (error) {
      if (Panic.is(error)) throw error;
      return Result.err(new PictureFetchFailed({ cause: summarize(error) }));
    } finally {
      read.endedAt = clock.now();
    }
  }

  const stoppedPictureRead = (tabId: number) =>
    Result.err(new CollectorInjectionFailed({ tabId, kind: "public-picture", cause: null }));

  async function readPublicPicture(tabId: number, requested: string, signal: AbortSignal) {
    if (signal.aborted) return stoppedPictureRead(tabId);
    const tab = tabs.get(tabId);
    publicPictureCalls.push({ tabId, signal, tab: tab && { ...tab } });
    const url = new URL(tab?.url ?? "about:blank");
    pictureUrls.push(url.href);
    const within = tabs.loads.findLast((load) => load.tabId === tabId);
    const read: Load = {
      tabId,
      url: url.href,
      at: clock.now(),
      byUser: false,
      endedAt: null,
      ...(within && { within }),
    };
    return readIn(read, signal, async () => {
      if (!pictureToRead(requested, url.href, ORIGINS)) return null;
      return options.publicPicture
        ? options.publicPicture(url, signal)
        : { base64: "AQID", contentType: "image/jpeg" };
    });
  }

  async function readGatedPicture(tabId: number, url: string, signal: AbortSignal) {
    if (signal.aborted) return stoppedPictureRead(tabId);
    pictureUrls.push(url);
    const read: Load = { tabId, url, at: clock.now(), byUser: false, endedAt: null };
    return readIn(read, signal, async () =>
      options.gatedPicture
        ? options.gatedPicture(url, signal)
        : { base64: "/9j/", contentType: "image/jpeg" },
    );
  }

  function startWorker(): Worker {
    let alive = true;
    const wrap = mortal(() => alive);
    const browserCall =
      <Args extends unknown[], R>(call: (...args: Args) => Promise<R>) =>
      async (...args: Args): Promise<R> => {
        const answer = await call(...args);
        options.onTabsAnswer?.();
        return answer;
      };
    const failing =
      <Args extends unknown[], R>(
        kind: BrowserCall,
        call: (...args: Args) => Promise<R>,
        failure: (first: Args[0]) => R | Promise<R>,
      ) =>
      async (...args: Args): Promise<R> =>
        options.fails?.(kind) ? failure(args[0]) : call(...args);
    const refused = () => Promise.reject(new Error("refused by the browser"));
    const storage = <T>(value: SessionValue<T>): SessionValue<T> => {
      const unavailable = (op: "get" | "set") => () =>
        Result.err(new SessionStorageUnavailable({ key: "fake", op, cause: new Error("quota") }));
      return mortalValue(
        {
          load: failing("storage", value.load, unavailable("get")),
          save: failing("storage", value.save, unavailable("set")),
        },
        wrap,
      );
    };
    const noCollector = (tabId: number, kind: "page" | "gated-picture" | "public-picture") =>
      Result.err(new CollectorInjectionFailed({ tabId, kind, cause: new Error("no frame") }));
    const fetcher = createFetcher({
      tabs: {
        // The browser refuses to describe a tab only once that tab is gone.
        get: wrap(
          failing("tabs", browserCall(tabs.api.get), (tabId) => {
            tabs.vanish(tabId);
            return refused();
          }),
        ),
        query: wrap(failing("tabs", browserCall(tabs.api.query), refused)),
        create: wrap(failing("tabs", browserCall(tabs.api.create), refused)),
        update: wrap(failing("tabs", browserCall(tabs.api.update), refused)),
        remove: wrap(failing("tabs", browserCall(tabs.api.remove), refused)),
      },
      windows: { update: wrap(failing("tabs", browserCall(tabs.windows.update), refused)) },
      clock: { now: clock.now, sleep: wrap(clock.sleep) },
      random: () => 0.5,
      origins: ORIGINS,
      throttleState: storage(throttleState),
      ownedTab: storage(ownedTab),
      ownedPictureTab: storage(ownedPictureTab),
      collectPage: wrap(failing("network", collectPage, (tabId) => noCollector(tabId, "page"))),
      fetchGatedPicture: wrap(
        failing("network", readGatedPicture, (tabId) => noCollector(tabId, "gated-picture")),
      ),
      fetchPublicPicture: wrap(
        failing("network", readPublicPicture, (tabId) => noCollector(tabId, "public-picture")),
      ),
    });
    return {
      fetcher,
      stop: () => {
        alive = false;
      },
    };
  }

  let worker = startWorker();

  const asAnswered = (result: Result<ItemPage<PortPicture>, ItemFailure>) =>
    result.isOk()
      ? ({ ok: true, ...result.value } as const)
      : ({ ok: false, error: result.error.code } as const);

  function run(ids: readonly number[], requester: Requester = myakiba) {
    const key = crypto.randomUUID() as RunKey;
    const events: RunEvent<PortPicture>[] = [];
    worker.fetcher.submit({
      key,
      requester,
      mfcItemIds: ids.map(itemId),
      emit: (event) => events.push(event),
    });
    return {
      key,
      events,
      done: () => events.some((event) => event.type === "done"),
      items: () => events.filter((event) => event.type === "item"),
      results: () =>
        events.flatMap((event) => (event.type === "item" ? [asAnswered(event.result)] : [])),
    };
  }

  return {
    clock,
    tabs,
    myakiba,
    calls,
    pictureUrls,
    publicPictureCalls,
    get fetcher() {
      return worker.fetcher;
    },
    run,
    settle: clock.runUntilIdle,
    loads(): readonly Load[] {
      const fetches = calls
        .filter((call) => call.mode === "fetch")
        .map((call) => ({
          tabId: call.tabId,
          url: `${ORIGINS.mfc}/item/${call.mfcItemId}`,
          at: call.at,
          byUser: false,
          endedAt: call.endedAt,
        }));
      return [...tabs.loads, ...fetches, ...pictureReads]
        .filter((load) => onMfc(load.url))
        .toSorted((a, b) => a.at - b.at);
    },
    restart(): void {
      worker.stop();
      worker = startWorker();
      worker.fetcher.closeLeftoverTabs();
    },
  };
}

export type FakeExtension = ReturnType<typeof fakeExtension>;
