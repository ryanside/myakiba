import type { MfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { reportDefect } from "@/lib/as-panic";
import type { ExtensionBridge, TakenPick } from "@/lib/extension-bridge";
import type { PickFailure } from "@/lib/pick-failure";

const PICKS_LOCK = "myakiba-picks";

/**
 * A pick on its way into the Item Database. A saved pick leaves the rows and becomes a draft row.
 * A discarded pick leaves once the extension drops it, and comes back failed as it was if the
 * extension does not answer.
 */
export type PickRow =
  | { readonly mfcItemId: MfcItemId; readonly title: string | null; readonly state: "saving" }
  | {
      readonly mfcItemId: MfcItemId;
      readonly title: string | null;
      readonly state: "failed";
      readonly reason: PickFailure;
    }
  | {
      readonly mfcItemId: MfcItemId;
      readonly title: string | null;
      readonly state: "discarding";
      readonly reason: PickFailure;
    };

type NotDiscarded = Extract<PickFailure, { kind: "stopped" } | { kind: "gone" }>;

type PickLocks = {
  readonly request: ((name: string, granted: () => Promise<void>) => Promise<void>) &
    ((
      name: string,
      options: { readonly ifAvailable: true },
      granted: (lock: Lock | null) => Promise<void>,
    ) => Promise<void>);
};

type PickIntakeDeps = {
  readonly bridge: Pick<ExtensionBridge, "takePicks" | "picksSaved" | "picksDiscarded">;
  /** Without Web Locks, as in an insecure context, each tab pulls on its own. */
  readonly locks: PickLocks | undefined;
  readonly visible: () => boolean;
  /** Aborts when the account that the picks go to goes away. */
  readonly account: AbortSignal;
};

/** What the page knows when it pulls or retries. */
export type PickContext = {
  /** Resolves, never rejects, once the server saved the pick's Item or refused it. */
  readonly save: (pick: TakenPick) => Promise<Result<{ readonly itemId: string }, PickFailure>>;
  readonly emailVerified: boolean;
  readonly onSaved: (itemIds: readonly string[]) => void;
};

const UNVERIFIED: PickFailure = { kind: "unverified" };
const STOPPED: NotDiscarded = { kind: "stopped" };
const GONE: NotDiscarded = { kind: "gone" };

const SETTLED_CAPTURE = "myakiba:settled-capture:";

type Settled = "saved" | "discarded";

const settledAs = (value: string | null): Settled | undefined =>
  value === "saved" || value === "discarded" ? value : undefined;

/**
 * The captures the server saved or the user discarded from this tab or from any Add tab of this
 * origin, so a take that still lists one never uploads it, even after the tab that settled it
 * closed. Each has its own key in `localStorage`, kept until a take no longer lists it, so two tabs
 * writing at once lose nothing. A storage that refuses still keeps this tab's.
 */
function settledCaptures() {
  const here = new Map<string, Settled>();
  return {
    get: (captureId: string): Settled | undefined =>
      here.get(captureId) ??
      settledAs(
        Result.try(() => localStorage.getItem(`${SETTLED_CAPTURE}${captureId}`)).unwrapOr(null),
      ),
    add: (captureId: string, settled: Settled) => {
      here.set(captureId, settled);
      Result.try(() => localStorage.setItem(`${SETTLED_CAPTURE}${captureId}`, settled));
    },
    keepOnly: (captureIds: ReadonlySet<string>) => {
      const keys = Result.try(() =>
        Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index)),
      ).unwrapOr([]);
      for (const key of keys) {
        if (
          !key?.startsWith(SETTLED_CAPTURE) ||
          captureIds.has(key.slice(SETTLED_CAPTURE.length))
        ) {
          continue;
        }
        Result.try(() => localStorage.removeItem(key));
      }
    },
  };
}

/**
 * Takes the extension's picks into the Item Database. The extension keeps each pick until this
 * reports it saved, after the server saved its Item, or discarded, after the user discarded it.
 * A pick that failed waits for the user's Retry, except one that waited for a verified email.
 * A pick belongs to the tab that took it until that tab saves or discards it, the extension drops
 * it, the account goes away, or the tab closes, and no tab uploads a capture any tab saved or
 * discarded.
 */
export function createPickIntake(deps: PickIntakeDeps) {
  const held = new Map<MfcItemId, { readonly pick: TakenPick; readonly row: PickRow }>();
  const settled = settledCaptures();
  /** The Items whose picks are this tab's, each with the release of its Web Lock. */
  const owned = new Map<MfcItemId, () => void>();
  /** The Items whose pick was saving when an answered take left them out, as after an unpick. */
  const unlisted = new Set<MfcItemId>();
  const listeners = new Set<() => void>();
  let rows: readonly PickRow[] = [];
  let pulling = false;
  let stopped = false;
  let answered = false;

  const changed = () => {
    rows = [...held.values()].map(({ row }) => row);
    for (const listener of listeners) listener();
  };

  const show = (pick: TakenPick, row: PickRow) => {
    held.set(pick.mfcItemId, { pick, row });
    changed();
  };

  /** Whether this tab may start to upload a pick now. */
  const mayUpload = () => deps.visible() && !deps.account.aborted;

  const fail = (pick: TakenPick, reason: PickFailure) => {
    if (deps.account.aborted) {
      drop([pick.mfcItemId]);
      return Result.err(reason);
    }
    const latest = held.get(pick.mfcItemId)?.pick ?? pick;
    const { mfcItemId, title } = latest;
    show(latest, { mfcItemId, title, state: "failed", reason });
    return Result.err(reason);
  };

  /** The user may have picked the Item again on MFC, so Retry uploads the page taken last. */
  const recapture = (pick: TakenPick) => {
    const entry = held.get(pick.mfcItemId);
    if (entry === undefined) return;
    if (entry.row.title === pick.title) held.set(pick.mfcItemId, { ...entry, pick });
    else show(pick, { ...entry.row, title: pick.title });
  };

  async function save(pick: TakenPick, context: PickContext): Promise<Result<void, PickFailure>> {
    const { mfcItemId, title } = pick;
    if (!context.emailVerified) return fail(pick, UNVERIFIED);
    show(pick, { mfcItemId, title, state: "saving" });
    const saved = await context.save(pick);
    const unpicked = unlisted.delete(mfcItemId);
    if (saved.isErr() && unpicked) {
      held.delete(mfcItemId);
      changed();
      return Result.err(saved.error);
    }
    if (saved.isErr()) return fail(pick, saved.error);
    settled.add(pick.captureId, "saved");
    held.delete(mfcItemId);
    changed();
    if (!deps.account.aborted) context.onSaved([saved.value.itemId]);
    return Result.ok();
  }

  /** Whether no other Add tab holds the Item's pick, which then stays this tab's. */
  const own = (mfcItemId: MfcItemId): Promise<boolean> => {
    const { locks } = deps;
    if (locks === undefined || owned.has(mfcItemId)) return Promise.resolve(true);
    const granted = Promise.withResolvers<boolean>();
    // Holds the lock until `release` lets it go or the tab closes. It never rejects.
    const hold = async () => {
      try {
        await locks.request(`${PICKS_LOCK}:${mfcItemId}`, { ifAvailable: true }, async (lock) => {
          granted.resolve(lock !== null);
          if (lock === null) return;
          await new Promise<void>((resolve) => {
            owned.set(mfcItemId, resolve);
          });
        });
      } catch (error) {
        granted.resolve(false);
        reportDefect(error);
      }
    };
    void hold();
    return granted.promise;
  };

  /**
   * Lets other tabs take the Item's picks once this tab shows no row for it. Call it while holding
   * the picks lock, as this tab's pull does, so no take another tab read before the pick settled is
   * still on its way.
   */
  const release = (mfcItemId: MfcItemId) => {
    if (held.has(mfcItemId)) return;
    owned.get(mfcItemId)?.();
    owned.delete(mfcItemId);
  };

  /** Takes the Items' rows off the page and lets the Items go. */
  const drop = (mfcItemIds: readonly MfcItemId[]) => {
    if (mfcItemIds.length === 0) return;
    for (const mfcItemId of mfcItemIds) {
      held.delete(mfcItemId);
      release(mfcItemId);
    }
    changed();
  };

  /** Releases the Item once this tab holds the picks lock, outside its pull. It never rejects. */
  const disown = async (mfcItemId: MfcItemId): Promise<void> => {
    try {
      await deps.locks?.request(PICKS_LOCK, async () => release(mfcItemId));
    } catch (error) {
      reportDefect(error);
    }
  };

  /** Whether this tab's pull uploads the pick. It runs under the picks lock. */
  const waiting = async (pick: TakenPick) => {
    if (settled.get(pick.captureId) !== undefined) return false;
    const row = held.get(pick.mfcItemId)?.row;
    if (row !== undefined) return row.state === "failed" && row.reason.kind === "unverified";
    if (!(await own(pick.mfcItemId))) return false;
    if (settled.get(pick.captureId) === undefined) return true;
    release(pick.mfcItemId);
    return false;
  };

  /**
   * Forgets what the extension no longer holds: settled captures, and the failed rows of the Items it
   * dropped, as after an unpick, letting those Items go. A row still saving goes if its save fails.
   * Only an answered take says what it holds.
   */
  const forgetDropped = (picks: readonly TakenPick[]) => {
    settled.keepOnly(new Set(picks.map((pick) => pick.captureId)));
    const listed = new Set(picks.map((pick) => pick.mfcItemId));
    const dropped: MfcItemId[] = [];
    for (const [mfcItemId, { row }] of held) {
      if (listed.has(mfcItemId)) unlisted.delete(mfcItemId);
      else if (row.state === "saving") unlisted.add(mfcItemId);
      else if (row.state === "failed") dropped.push(mfcItemId);
    }
    drop(dropped);
  };

  // A row still saving or discarding goes once that ends. The next account's Add page takes the rest.
  deps.account.addEventListener("abort", () => {
    drop([...held.values()].flatMap(({ row }) => (row.state === "failed" ? [row.mfcItemId] : [])));
  });

  async function takeAndSave(context: PickContext): Promise<void> {
    if (!mayUpload()) return;
    const taken = await deps.bridge.takePicks();
    const stops = taken.isErr() || (taken.value === null && stopped);
    if (stopped !== stops || !answered) {
      stopped = stops;
      answered = true;
      changed();
    }
    if (taken.isErr() || taken.value === null) return;
    forgetDropped(taken.value);
    // Taking deletes nothing, so picks a tab hid too late to upload wait for the tab now showing.
    if (mayUpload()) {
      for (const pick of taken.value) recapture(pick);
      await Promise.all(
        taken.value.map(async (pick) => {
          if (!(await waiting(pick))) return;
          if (mayUpload()) await save(pick, context);
          release(pick.mfcItemId);
        }),
      );
    }
    const [first, ...rest] = taken.value
      .filter((pick) => settled.get(pick.captureId) === "saved")
      .map((pick) => pick.captureId);
    // A report that does not arrive is harmless: the next pull reports it again.
    if (first !== undefined) await deps.bridge.picksSaved([first, ...rest]);
  }

  return {
    /**
     * Runs on load and whenever the tab shows again. A hidden tab does nothing, and a second Add tab
     * waits for the first to finish, so it finds only the picks the first left, and leaves any pick
     * another tab still holds.
     * It never rejects: a defect is reported here, so a listener can start it without waiting.
     */
    pull: async (context: PickContext): Promise<void> => {
      if (pulling) return;
      pulling = true;
      try {
        if (deps.locks === undefined) await takeAndSave(context);
        else await deps.locks.request(PICKS_LOCK, () => takeAndSave(context));
      } catch (error) {
        reportDefect(error);
      } finally {
        pulling = false;
      }
    },
    retry: async (
      mfcItemId: MfcItemId,
      context: PickContext,
    ): Promise<Result<void, PickFailure>> => {
      const entry = held.get(mfcItemId);
      if (entry === undefined || entry.row.state !== "failed") return Result.ok();
      const saved = await save(entry.pick, context);
      void disown(mfcItemId);
      if (saved.isOk()) await deps.bridge.picksSaved([entry.pick.captureId]);
      return saved;
    },
    discard: async (mfcItemId: MfcItemId): Promise<Result<void, NotDiscarded>> => {
      const entry = held.get(mfcItemId);
      if (entry === undefined || entry.row.state !== "failed") return Result.ok();
      show(entry.pick, { ...entry.row, state: "discarding" });
      const discarded = await deps.bridge.picksDiscarded([entry.pick.captureId]);
      if (discarded.isErr()) {
        // The extension refuses once the site's other address has the pick, and a take then leaves it out.
        const taken = await deps.bridge.takePicks();
        // The pick is the next account's now, so its page hears nothing of this one's Discard.
        if (deps.account.aborted) {
          drop([mfcItemId]);
          return Result.ok();
        }
        if (taken.unwrapOr(null)?.every((pick) => pick.captureId !== entry.pick.captureId)) {
          drop([mfcItemId]);
          return Result.err(GONE);
        }
        fail(entry.pick, entry.row.reason);
        return Result.err(STOPPED);
      }
      settled.add(entry.pick.captureId, "discarded");
      held.delete(mfcItemId);
      changed();
      void disown(mfcItemId);
      return Result.ok();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    rows: () => rows,
    /** Whether the extension's last answer to a take said it stopped. */
    stopped: () => stopped,
    /** Whether a take has been answered or timed out yet, so the page stops waiting for picks. */
    answered: () => answered,
  };
}
