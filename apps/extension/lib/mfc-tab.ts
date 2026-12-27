import type { MfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { stoppedBy } from "./clock";
import type { Clock } from "./clock";
import { PAGE_TIMEOUT_MS } from "./collect";
import type { SessionStorageUnavailable } from "./errors/session-storage-unavailable";
import type { TabEditRefused } from "./errors/tab-edit-refused";
import type { TabQueryFailed } from "./errors/tab-query-failed";
import type { WindowFocusRefused } from "./errors/window-focus-refused";
import { withoutPort } from "./match-pattern";
import { mfcItemUrl } from "./origins";
import type { Origins } from "./origins";
import { inContext, onOrigin, ownedTab } from "./owned-tab";
import type { LiveRequester, OwnedTab, TabOpenFailure } from "./owned-tab";
import type { SessionValue } from "./session-value";
import type { Tab, Tabs } from "./tabs";
import type { Throttle } from "./throttle";

export type MfcTabLease = { readonly kind: "borrowed" | "owned"; readonly tabId: number };

export type LeaseFailure = TabOpenFailure | TabQueryFailed;

export type ChallengeShowFailure = TabOpenFailure | TabEditRefused | WindowFocusRefused;

const NAVIGATION_POLL_MS = 500;

export function createMfcTabs(deps: {
  readonly tabs: Tabs;
  readonly clock: Clock;
  readonly origins: Origins;
  readonly owned: SessionValue<OwnedTab>;
  readonly throttle: Pick<Throttle, "load">;
}) {
  const { tabs, clock, origins } = deps;
  const own = ownedTab({
    tabs,
    clock,
    origin: origins.mfc,
    record: deps.owned,
    throttle: deps.throttle,
    turnMs: PAGE_TIMEOUT_MS,
  });
  let borrowing = true;

  async function loadedMfcTabs(): Promise<Result<readonly Tab[], TabQueryFailed>> {
    const onMfcHost = await tabs.query({
      url: withoutPort(`${origins.mfc}/*`),
      status: "complete",
      discarded: false,
    });
    return onMfcHost.map((found) => found.filter((tab) => onOrigin(tab.url, origins.mfc)));
  }

  async function borrowable(
    context: Parameters<typeof inContext>[1],
  ): Promise<Result<number | null, TabQueryFailed>> {
    if (!borrowing) return Result.ok(null);
    const open = await loadedMfcTabs();
    return open.map((found) => found.find((tab) => inContext(tab, context))?.id ?? null);
  }

  return {
    lease(
      requester: LiveRequester,
      signal: AbortSignal,
    ): Promise<Result<MfcTabLease, LeaseFailure>> {
      return Result.gen(async function* () {
        const { context } = requester();
        const owned = yield* Result.await(own.landedIn(context));
        if (owned !== null) return Result.ok({ kind: "owned", tabId: owned } as const);
        const borrowed = yield* Result.await(borrowable(context));
        if (borrowed !== null) return Result.ok({ kind: "borrowed", tabId: borrowed } as const);
        const tabId = yield* Result.await(own.load(requester, `${origins.mfc}/`, signal));
        return Result.ok({ kind: "owned", tabId } as const);
      });
    },

    showChallenge(
      requester: LiveRequester,
      mfcItemId: MfcItemId,
      signal: AbortSignal,
    ): Promise<Result<number, ChallengeShowFailure>> {
      return Result.gen(async function* () {
        const tabId = yield* Result.await(
          own.load(requester, mfcItemUrl(mfcItemId, origins), signal),
        );
        if (signal.aborted) return Result.err(stoppedBy(signal));
        const shown = yield* Result.await(own.show(tabId, signal));
        if (shown?.windowId !== undefined) yield* Result.await(tabs.focusWindow(shown.windowId));
        return Result.ok(tabId);
      });
    },

    async *navigations(tabId: number, signal: AbortSignal): AsyncGenerator<"shown" | "reloaded"> {
      let shown: string | null = null;
      let loading = false;
      while (!signal.aborted) {
        const watched = await tabs.get(tabId);
        if (watched.isErr()) return;
        const tab = watched.value;
        const page = `${tab.url ?? ""}\n${tab.title ?? ""}`;
        if (tab.status !== "complete") loading = true;
        else if (shown === null || loading || page !== shown) {
          const navigation = shown === null && !loading ? "shown" : "reloaded";
          shown = page;
          loading = false;
          yield navigation;
        }
        await clock.sleep(NAVIGATION_POLL_MS, signal);
      }
    },

    async handBackIfPossible(requester: LiveRequester, signal: AbortSignal): Promise<boolean> {
      if (signal.aborted) return false;
      const { tabId } = requester();
      const shown = await tabs.update(tabId, { active: true });
      if (shown.isErr()) return false;
      if (shown.value?.windowId === undefined) return true;
      const focused = await tabs.focusWindow(shown.value.windowId);
      return focused.isOk();
    },

    claim: own.claim,

    closeOwned: own.release,

    stopBorrowing(): void {
      borrowing = false;
    },

    release(): Promise<Result<void, SessionStorageUnavailable>> {
      borrowing = true;
      return own.release();
    },
  };
}
