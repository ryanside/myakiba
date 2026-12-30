import type { MfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { reportDefect } from "@/lib/as-panic";
import type { ExtensionBridge, TakenPick } from "@/lib/extension-bridge";
import type { PickFailure } from "@/lib/pick-failure";

const PICKS_LOCK = "myakiba-picks";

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

type PickStopped = Extract<PickFailure, { kind: "stopped" }>;

type PickLocks = {
  readonly request: ((name: string, granted: () => Promise<void>) => Promise<void>) &
    ((
      name: string,
      options: { readonly ifAvailable: true },
      granted: (lock: Lock | null) => Promise<void>,
    ) => Promise<void>);
};

export type SettledCaptures = ReturnType<typeof settledCaptures>;

type PickIntakeDeps = {
  readonly bridge: Pick<ExtensionBridge, "takePicks" | "picksSaved" | "picksDiscarded">;
  readonly locks: PickLocks | undefined;
  readonly visible: () => boolean;
  readonly account: AbortSignal;
  readonly settled: SettledCaptures;
};

export type PickContext = {
  readonly save: (pick: TakenPick) => Promise<Result<{ readonly itemId: string }, PickFailure>>;
  readonly emailVerified: boolean;
  readonly onSaved: (itemIds: readonly string[]) => void;
};

const UNVERIFIED: PickFailure = { kind: "unverified" };
const STOPPED: PickStopped = { kind: "stopped" };

const SETTLED_CAPTURE = "myakiba:settled-capture:";

type Settled = "saved" | "discarded";

const settledAs = (value: string | null): Settled | undefined =>
  value === "saved" || value === "discarded" ? value : undefined;

export function settledCaptures() {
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

export function createPickIntake(deps: PickIntakeDeps) {
  const { account, settled } = deps;
  const held = new Map<MfcItemId, { readonly pick: TakenPick; readonly row: PickRow }>();
  const owned = new Map<MfcItemId, () => void>();
  const droppedWhileSaving = new Set<MfcItemId>();
  const listeners = new Set<() => void>();
  let rows: readonly PickRow[] = [];
  let pulling = false;
  let stopped = false;
  let answered = false;

  const changed = () => {
    rows = account.aborted ? [] : [...held.values()].map(({ row }) => row);
    for (const listener of listeners) listener();
  };

  const show = (pick: TakenPick, row: PickRow) => {
    held.set(pick.mfcItemId, { pick, row });
    changed();
  };

  const release = (mfcItemId: MfcItemId) => {
    if (held.has(mfcItemId)) return;
    owned.get(mfcItemId)?.();
    owned.delete(mfcItemId);
  };

  const fail = (pick: TakenPick, reason: PickFailure) => {
    if (account.aborted) {
      held.delete(pick.mfcItemId);
      release(pick.mfcItemId);
      return Result.err(reason);
    }
    const latest = held.get(pick.mfcItemId)?.pick ?? pick;
    const { mfcItemId, title } = latest;
    show(latest, { mfcItemId, title, state: "failed", reason });
    return Result.err(reason);
  };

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
    const unpicked = droppedWhileSaving.delete(mfcItemId);
    if (saved.isErr() && unpicked) {
      held.delete(mfcItemId);
      changed();
      return Result.err(saved.error);
    }
    if (saved.isErr()) return fail(pick, saved.error);
    settled.add(pick.captureId, "saved");
    held.delete(mfcItemId);
    changed();
    context.onSaved([saved.value.itemId]);
    return Result.ok();
  }

  const tryOwn = (mfcItemId: MfcItemId): Promise<boolean> => {
    const { locks } = deps;
    if (locks === undefined || owned.has(mfcItemId)) return Promise.resolve(true);
    const granted = Promise.withResolvers<boolean>();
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

  const disown = async (mfcItemId: MfcItemId): Promise<void> => {
    try {
      await deps.locks?.request(PICKS_LOCK, async () => release(mfcItemId));
    } catch (error) {
      reportDefect(error);
    }
  };

  const claimForUpload = async (pick: TakenPick) => {
    if (settled.get(pick.captureId) !== undefined) return false;
    const row = held.get(pick.mfcItemId)?.row;
    if (row !== undefined) return row.state === "failed" && row.reason.kind === "unverified";
    if (!(await tryOwn(pick.mfcItemId))) return false;
    if (!account.aborted && settled.get(pick.captureId) === undefined) return true;
    release(pick.mfcItemId);
    return false;
  };

  const forgetDropped = (picks: readonly TakenPick[]) => {
    settled.keepOnly(new Set(picks.map((pick) => pick.captureId)));
    const listed = new Set(picks.map((pick) => pick.mfcItemId));
    const dropped: MfcItemId[] = [];
    for (const [mfcItemId, { row }] of held) {
      if (listed.has(mfcItemId)) droppedWhileSaving.delete(mfcItemId);
      else if (row.state === "saving") droppedWhileSaving.add(mfcItemId);
      else if (row.state === "failed") dropped.push(mfcItemId);
    }
    if (dropped.length === 0) return;
    for (const mfcItemId of dropped) {
      held.delete(mfcItemId);
      release(mfcItemId);
    }
    changed();
  };

  async function takeAndSave(context: PickContext): Promise<void> {
    if (!deps.visible()) return;
    const taken = await deps.bridge.takePicks();
    const stops = taken.isErr() || (taken.value === null && stopped);
    if (stopped !== stops || !answered) {
      stopped = stops;
      answered = true;
      changed();
    }
    if (taken.isErr() || taken.value === null) return;
    forgetDropped(taken.value);
    if (deps.visible()) {
      for (const pick of taken.value) recapture(pick);
      await Promise.all(
        taken.value.map(async (pick) => {
          if (!(await claimForUpload(pick))) return;
          await save(pick, context);
          release(pick.mfcItemId);
        }),
      );
    }
    const [first, ...rest] = taken.value
      .filter((pick) => settled.get(pick.captureId) === "saved")
      .map((pick) => pick.captureId);
    if (first !== undefined) await deps.bridge.picksSaved([first, ...rest]);
  }

  const forgetAll = () => {
    for (const [mfcItemId, { row }] of held) {
      if (row.state !== "failed") continue;
      held.delete(mfcItemId);
      release(mfcItemId);
    }
    changed();
  };
  account.addEventListener("abort", forgetAll, { once: true });

  return {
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
    discard: async (mfcItemId: MfcItemId): Promise<Result<void, PickStopped>> => {
      const entry = held.get(mfcItemId);
      if (entry === undefined || entry.row.state !== "failed") return Result.ok();
      show(entry.pick, { ...entry.row, state: "discarding" });
      const discarded = await deps.bridge.picksDiscarded([entry.pick.captureId]);
      if (discarded.isErr()) {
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
    stopped: () => stopped,
    answered: () => answered,
  };
}
