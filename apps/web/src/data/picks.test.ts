import { describe, expect, spyOn, test } from "bun:test";
import { mfcItemId } from "@myakiba/mfc/page";
import type { MfcItemId } from "@myakiba/mfc/page";
import { Result } from "better-result";
import { createExtensionBridge } from "@/lib/extension-bridge";
import type { TakenPick } from "@/lib/extension-bridge";
import type { PickFailure } from "@/lib/pick-failure";
import { fakeExtension, captureIdOf, fakePick } from "../../test/fake-extension";
import type { FakePick } from "../../test/fake-extension";
import { fakeLocks } from "../../test/fake-locks";
import { createPickIntake } from "./picks";

type Saved = Result<{ readonly itemId: string }, PickFailure>;

function id(value: number): MfcItemId {
  const parsed = mfcItemId(value);
  if (parsed === null) throw new Error(`${value} is no MFC item id`);
  return parsed;
}

const savedAs = (pick: TakenPick): Saved => Result.ok({ itemId: `item-${pick.mfcItemId}` });

type Granted = (lock: Lock | null) => Promise<void>;

function deferred<Value>() {
  let release: (value: Value) => void = () => {};
  const promise = new Promise<Value>((resolve) => {
    release = resolve;
  });
  return { promise, resolve: release };
}

const sleep = (ms: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

const until = async (done: () => boolean) => {
  while (!done()) {
    await new Promise((resolve) => {
      setTimeout(resolve, 1);
    });
  }
};

function tab({
  extension,
  locks = fakeLocks(),
  save = async (pick: TakenPick) => savedAs(pick),
  discardSent = Promise.resolve(),
  takeDelivered = () => Promise.resolve(true),
  account = new AbortController().signal,
}: {
  readonly extension: ReturnType<typeof fakeExtension>;
  readonly locks?: ReturnType<typeof fakeLocks> | undefined;
  readonly save?: (pick: TakenPick) => Promise<Saved>;
  /** Holds each discard on its way to the extension until it resolves. */
  readonly discardSent?: Promise<unknown>;
  /** Holds each take's answer on its way to the page, after the extension read its picks. */
  readonly takeDelivered?: () => Promise<true>;
  readonly account?: AbortSignal;
}) {
  const shown = { visible: true, verified: true };
  const uploads: number[] = [];
  const draft: string[] = [];
  const bridge = createExtensionBridge(extension.window, { picksAnswerMs: 50 });
  const tabLocks = locks?.tab();
  const intake = createPickIntake({
    bridge: {
      ...bridge,
      takePicks: async () => {
        const taken = await bridge.takePicks();
        await takeDelivered();
        return taken;
      },
      picksDiscarded: async (captureIds) => {
        await discardSent;
        return bridge.picksDiscarded(captureIds);
      },
    },
    locks: tabLocks,
    visible: () => shown.visible,
    account,
  });
  const context = () => ({
    emailVerified: shown.verified,
    onSaved: (itemIds: readonly string[]) => draft.push(...itemIds),
    save: (pick: TakenPick) => {
      uploads.push(pick.mfcItemId);
      return save(pick);
    },
  });
  return {
    intake: {
      ...intake,
      pull: () => intake.pull(context()),
      retry: (pickId: MfcItemId) => intake.retry(pickId, context()),
    },
    shown,
    uploads,
    draft,
    /** Closes the tab: the browser drops its locks, and its work never finishes. */
    close: () => tabLocks?.close(),
  };
}

const picked = (...picks: FakePick[]) => fakeExtension({ picks });

const repick = (pick: FakePick, html: string, title = pick.title): FakePick => ({
  ...pick,
  captureId: crypto.randomUUID(),
  html,
  title,
});

describe("pulling picks", () => {
  test("saves each pick, adds its Item to the draft and reports the saved picks", async () => {
    const extension = picked(fakePick(1), fakePick(2));
    const { intake, uploads, draft } = tab({ extension });

    await intake.pull();

    expect(uploads).toEqual([1, 2]);
    expect(draft).toEqual(["item-1", "item-2"]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [captureIdOf(1), captureIdOf(2)] },
    ]);
    expect(extension.picks()).toEqual([]);
    expect(intake.rows()).toEqual([]);
  });

  test("a second tab does nothing while the first holds the picks lock, and uploads nothing it saved", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const holding = deferred<Saved>();
    const first = tab({ extension, locks, save: () => holding.promise });
    const second = tab({ extension, locks });

    const pulling = first.intake.pull();
    await until(() => first.uploads.length === 1);
    const secondPulling = second.intake.pull();
    await sleep(20);
    const takesWhileHeld = extension.takes();
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await Promise.all([pulling, secondPulling]);

    expect(takesWhileHeld).toBe(1);
    expect(second.uploads).toEqual([]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });

  test("a tab hidden while taking picks leaves them, so the tab now showing saves them", async () => {
    const locks = fakeLocks();
    const extension = fakeExtension({
      picks: [fakePick(1)],
      onTake: () => {
        if (extension.takes() > 1) return;
        first.shown.visible = false;
        pullingSecond = second.intake.pull();
      },
    });
    const first = tab({ extension, locks });
    const second = tab({ extension, locks });
    let pullingSecond: Promise<void> = Promise.resolve();

    await first.intake.pull();
    await pullingSecond;

    expect(first.uploads).toEqual([]);
    expect(first.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });

  test("a tab hidden while it asks for a pick's lock leaves the pick, so the tab now showing saves it", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({
      extension,
      locks: {
        tab: () => {
          const own = locks.tab();
          const request: typeof own.request = (name, ...args) => {
            if (args.length === 2) first.shown.visible = false;
            return own.request(name, ...args);
          };
          return { ...own, request };
        },
      },
    });
    const second = tab({ extension, locks });

    await first.intake.pull();
    await second.intake.pull();

    expect(first.uploads).toEqual([]);
    expect(first.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([1]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab hidden while its take is on its way still reports a pick another tab saved", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const held = deferred<true>();
    const first = tab({
      extension,
      locks,
      save: async (pick) => {
        // The report that follows this save never reaches the extension.
        extension.setInstalled(false);
        return savedAs(pick);
      },
    });
    const second = tab({ extension, locks, takeDelivered: () => held.promise });
    await first.intake.pull();
    first.close();
    extension.setInstalled(true);

    const pulling = second.intake.pull();
    await until(() => extension.takes() === 2);
    second.shown.visible = false;
    held.resolve(true);
    await pulling;

    expect(second.uploads).toEqual([]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
    expect(extension.picks()).toEqual([]);
  });

  test("a hidden tab keeps the picks in the extension and saves them when it shows again", async () => {
    const extension = fakeExtension({
      picks: [fakePick(1)],
      onTake: () => {
        if (extension.takes() === 1) shown.visible = false;
      },
    });
    const { intake, shown, uploads } = tab({ extension, locks: undefined });

    await intake.pull();
    const whileHidden = { uploads: [...uploads], kept: extension.picks().length };
    shown.visible = true;
    await intake.pull();

    expect(whileHidden).toEqual({ uploads: [], kept: 1 });
    expect(uploads).toEqual([1]);
    expect(extension.picks()).toEqual([]);
  });

  test("a queued tab that went hidden waits for a later pull", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const holding = deferred<Saved>();
    const first = tab({
      extension,
      locks,
      save: () => holding.promise,
    });
    const second = tab({ extension, locks });

    const pulling = first.intake.pull();
    await until(() => first.uploads.length === 1);
    const secondPulling = second.intake.pull();
    second.shown.visible = false;
    holding.resolve(Result.err({ kind: "unsaved" }));
    await Promise.all([pulling, secondPulling]);

    expect(extension.takes()).toBe(1);
    expect(second.uploads).toEqual([]);
  });

  test("starts no second pull in a tab while one runs", async () => {
    const extension = picked(fakePick(1));
    const holding = deferred<Saved>();
    const { intake } = tab({ extension, locks: undefined, save: () => holding.promise });

    const pulling = intake.pull();
    await intake.pull();
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await pulling;

    expect(extension.takes()).toBe(1);
  });

  test("reports a pick saved only after the server answered its save", async () => {
    const extension = picked(fakePick(1, "Rem 1/7"));
    const holding = deferred<Saved>();
    const { intake, draft } = tab({ extension, save: () => holding.promise });

    const pulling = intake.pull();
    await until(() => intake.rows().length === 1);
    const whileSaving = { rows: intake.rows(), acknowledged: [...extension.acknowledged] };
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await pulling;

    expect(whileSaving).toEqual({
      rows: [{ mfcItemId: id(1), title: "Rem 1/7", state: "saving" }],
      acknowledged: [],
    });
    expect(draft).toEqual(["item-1"]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });

  test("reports only the capture it uploaded, so a re-pick made during the upload stays in the extension", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const holding = deferred<Saved>();
    const { intake } = tab({ extension, save: () => holding.promise });

    const pulling = intake.pull();
    await until(() => intake.rows().length === 1);
    const again = repick(original, "<html>again</html>");
    extension.setPicks([again]);
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await pulling;

    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [original.captureId] },
    ]);
    expect(extension.picks()).toEqual([again]);
  });

  test("keeps a pick whose save failed, shows why and reports only the saved ones", async () => {
    const extension = picked(fakePick(1), fakePick(2));
    const { intake, draft } = tab({
      extension,
      save: async (pick) =>
        pick.mfcItemId === 1 ? Result.err({ kind: "busy" } as const) : savedAs(pick),
    });

    await intake.pull();

    expect(intake.rows()).toEqual([
      { mfcItemId: id(1), title: "Item 1", state: "failed", reason: { kind: "busy" } },
    ]);
    expect(draft).toEqual(["item-2"]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(2)] }]);
    expect(extension.picks().map((pick) => pick.mfcItemId)).toEqual([1]);
  });

  test("leaves a failed pick for the user's Retry instead of uploading it on every pull", async () => {
    const extension = picked(fakePick(1));
    const { intake, uploads } = tab({
      extension,
      save: async () => Result.err({ kind: "unsaved" } as const),
    });

    await intake.pull();
    await intake.pull();

    expect(extension.takes()).toBe(2);
    expect(uploads).toEqual([1]);
  });

  test("uploads nothing for an unverified email and keeps the picks", async () => {
    const extension = picked(fakePick(1), fakePick(2));
    const { intake, shown, uploads } = tab({ extension });
    shown.verified = false;

    await intake.pull();

    expect(uploads).toEqual([]);
    expect(intake.rows().map((row) => row.state === "failed" && row.reason)).toEqual([
      { kind: "unverified" },
      { kind: "unverified" },
    ]);
    expect(extension.acknowledged).toEqual([]);
    expect(extension.picks()).toHaveLength(2);
  });

  test("saves the picks that waited for a verified email on the next pull", async () => {
    const extension = picked(fakePick(1));
    const { intake, shown, draft } = tab({ extension });
    shown.verified = false;
    await intake.pull();

    shown.verified = true;
    await intake.pull();

    expect(draft).toEqual(["item-1"]);
    expect(intake.rows()).toEqual([]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });

  test("reads a silent extension as no picks", async () => {
    const extension = fakeExtension({ picks: [fakePick(1)], answersPicks: false });
    const { intake, uploads } = tab({ extension });

    await intake.pull();

    expect(extension.takes()).toBe(1);
    expect(uploads).toEqual([]);
    expect(intake.rows()).toEqual([]);
  });

  test("tells subscribers when the extension stops answering and when it answers again", async () => {
    const extension = picked();
    const { intake } = tab({ extension });
    const seen: boolean[] = [];
    intake.subscribe(() => seen.push(intake.stopped()));

    await intake.pull();
    expect(intake.stopped()).toBe(false);
    extension.stopTakes(true);
    await intake.pull();
    await intake.pull();
    expect(intake.stopped()).toBe(true);
    extension.stopTakes(false);
    await intake.pull();

    expect(intake.stopped()).toBe(false);
    expect(seen).toEqual([false, true, false]);
  });

  test("a take the extension never answers leaves the stopped notice as the last answer set it", async () => {
    const extension = picked();
    const { intake } = tab({ extension });
    extension.stopTakes(true);
    await intake.pull();
    const seen: boolean[] = [];
    intake.subscribe(() => seen.push(intake.stopped()));

    extension.setInstalled(false);
    await intake.pull();

    expect(intake.stopped()).toBe(true);
    expect(seen).toEqual([]);
  });

  test("says once the extension has answered, whether with picks or not", async () => {
    const { intake } = tab({ extension: picked() });
    const seen: boolean[] = [];
    intake.subscribe(() => seen.push(intake.answered()));
    expect(intake.answered()).toBe(false);

    await intake.pull();
    await intake.pull();

    expect(intake.answered()).toBe(true);
    expect(seen).toEqual([true]);
  });

  test("reports a saved pick again when the extension missed its report, and never uploads it again", async () => {
    const extension = picked(fakePick(1));
    let saves = 0;
    const { intake, uploads, draft } = tab({
      extension,
      save: async (pick) => {
        saves += 1;
        if (saves > 1) return Result.err({ kind: "busy" } as const);
        // The report that follows this save never reaches the extension.
        extension.setInstalled(false);
        return savedAs(pick);
      },
    });

    await intake.pull();
    const reportMissed = {
      kept: extension.picks().length,
      acknowledged: [...extension.acknowledged],
    };
    extension.setInstalled(true);
    await intake.pull();

    expect(reportMissed).toEqual({ kept: 1, acknowledged: [] });
    expect(intake.rows()).toEqual([]);
    expect(uploads).toEqual([1]);
    expect(draft).toEqual(["item-1"]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
    expect(extension.picks()).toEqual([]);
  });

  test("reports a saved pick and never uploads it again when the browser stores nothing", async () => {
    const full = new DOMException("The quota has been exceeded.", "QuotaExceededError");
    const refused = spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw full;
    });
    const extension = picked(fakePick(1));
    const { intake, uploads } = tab({ extension });

    await intake.pull();
    await intake.pull();
    refused.mockRestore();

    expect(uploads).toEqual([1]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
    expect(extension.picks()).toEqual([]);
  });

  test("tells subscribers each time the rows change", async () => {
    const extension = picked(fakePick(1));
    const { intake } = tab({ extension });
    const seen: number[] = [];
    const stop = intake.subscribe(() => seen.push(intake.rows().length));

    await intake.pull();
    stop();

    expect(seen).toEqual([0, 1, 0]);
  });
});

describe("a failed pick", () => {
  test("Retry uploads the page from the latest pull after the user picks it again", async () => {
    const original = fakePick(1, "Rem 1/7");
    const extension = picked({ ...original, html: "old HTML" });
    const pages: string[] = [];
    let failing = true;
    const { intake } = tab({
      extension,
      save: async (pick) => {
        pages.push(await pick.page.text());
        return failing
          ? Result.err({ kind: "rejected", message: "Wrong page" } as const)
          : savedAs(pick);
      },
    });
    await intake.pull();

    extension.setPicks([repick(original, "corrected HTML", "Rem 1/7 (2nd run)")]);
    await intake.pull();
    const beforeRetry = intake.rows();
    failing = false;
    await intake.retry(id(1));

    expect(pages).toEqual(["old HTML", "corrected HTML"]);
    expect(beforeRetry).toEqual([
      {
        mfcItemId: id(1),
        title: "Rem 1/7 (2nd run)",
        state: "failed",
        reason: { kind: "rejected", message: "Wrong page" },
      },
    ]);
  });

  test("a Retry that fails while a new capture arrives keeps the new capture", async () => {
    const original = fakePick(1);
    const extension = picked({ ...original, html: "old HTML" });
    const pages: string[] = [];
    const answers = [deferred<Saved>(), deferred<Saved>()];
    const { intake } = tab({
      extension,
      save: async (pick) => {
        const answer = answers[pages.length];
        pages.push(await pick.page.text());
        return answer ? answer.promise : savedAs(pick);
      },
    });
    const pulling = intake.pull();
    await until(() => pages.length === 1);
    answers[0]?.resolve(Result.err({ kind: "unsaved" }));
    await pulling;

    const retrying = intake.retry(id(1));
    await until(() => pages.length === 2);
    extension.setPicks([repick(original, "corrected HTML")]);
    await intake.pull();
    answers[1]?.resolve(Result.err({ kind: "unsaved" }));
    await retrying;
    await intake.retry(id(1));

    expect(pages).toEqual(["old HTML", "old HTML", "corrected HTML"]);
  });

  test("a later pull changes nothing for a subscriber when the failed pick looks the same", async () => {
    const extension = picked(fakePick(1));
    const { intake } = tab({
      extension,
      save: async () => Result.err({ kind: "unsaved" } as const),
    });
    await intake.pull();
    const before = intake.rows();

    await intake.pull();

    expect(intake.rows()).toBe(before);
  });

  test("Retry saves it and then reports it saved", async () => {
    const extension = picked(fakePick(1));
    let failing = true;
    const { intake, draft } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "unsaved" } as const) : savedAs(pick)),
    });
    await intake.pull();

    failing = false;
    const retried = await intake.retry(id(1));

    expect(retried.isOk()).toBe(true);
    expect(draft).toEqual(["item-1"]);
    expect(intake.rows()).toEqual([]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });

  test("a pull whose take was read before Retry saved the pick does not upload it again", async () => {
    const extension = picked(fakePick(1));
    let saves = 0;
    let delivered = Promise.resolve(true as const);
    const held = deferred<true>();
    const { intake, uploads, draft } = tab({
      extension,
      // The first save fails, Retry's is saved, and any later one fails.
      save: async (pick) => {
        saves += 1;
        return saves === 2 ? savedAs(pick) : Result.err({ kind: "busy" } as const);
      },
      takeDelivered: () => delivered,
    });
    await intake.pull();

    delivered = held.promise;
    const pulling = intake.pull();
    await until(() => extension.takes() === 2);
    const retried = await intake.retry(id(1));
    held.resolve(true);
    await pulling;

    expect(retried.isOk()).toBe(true);
    expect(intake.rows()).toEqual([]);
    expect(uploads).toEqual([1, 1]);
    expect(draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a pull forgets a failed pick the extension no longer holds, so Retry uploads nothing after an unpick", async () => {
    const extension = picked(fakePick(1));
    const { intake, uploads, draft } = tab({
      extension,
      save: async () => Result.err({ kind: "busy" } as const),
    });
    await intake.pull();
    extension.setPicks([]);

    await intake.pull();
    const retried = await intake.retry(id(1));

    expect(intake.rows()).toEqual([]);
    expect(retried.isOk()).toBe(true);
    expect(uploads).toEqual([1]);
    expect(draft).toEqual([]);
  });

  test("a take the extension never answers keeps a failed pick for Retry", async () => {
    const extension = picked(fakePick(1));
    let failing = true;
    const { intake, draft } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "busy" } as const) : savedAs(pick)),
    });
    await intake.pull();
    extension.setInstalled(false);

    await intake.pull();
    const afterSilence = intake.rows();
    extension.setInstalled(true);
    failing = false;
    await intake.retry(id(1));

    expect(afterSilence).toEqual([
      { mfcItemId: id(1), title: "Item 1", state: "failed", reason: { kind: "busy" } },
    ]);
    expect(draft).toEqual(["item-1"]);
  });

  test("Retry reports the capture it uploaded, the one taken last", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    let failing = true;
    const { intake } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "unsaved" } as const) : savedAs(pick)),
    });
    await intake.pull();
    const again = repick(original, "<html>again</html>");
    extension.setPicks([again]);
    await intake.pull();

    failing = false;
    await intake.retry(id(1));

    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [again.captureId] },
    ]);
    expect(extension.picks()).toEqual([]);
  });

  test("Retry that fails again keeps it and answers why", async () => {
    const extension = picked(fakePick(1));
    const { intake } = tab({
      extension,
      save: async () =>
        Result.err({ kind: "rejected", message: "The page is for a different item" } as const),
    });
    await intake.pull();

    const retried = await intake.retry(id(1));

    expect(retried.isErr() && retried.error).toEqual({
      kind: "rejected",
      message: "The page is for a different item",
    });
    expect(intake.rows()).toHaveLength(1);
    expect(extension.acknowledged).toEqual([]);
  });

  test("Discard tells the extension to drop it and removes its row", async () => {
    const extension = picked(fakePick(1), fakePick(2));
    const { intake } = tab({
      extension,
      save: async () => Result.err({ kind: "unsaved" } as const),
    });
    await intake.pull();

    const discarded = await intake.discard(id(1));

    expect(discarded.isOk()).toBe(true);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
    expect(intake.rows().map((row) => row.mfcItemId)).toEqual([id(2)]);
    expect(extension.picks().map((pick) => pick.mfcItemId)).toEqual([2]);
  });

  test("Discard names the capture its row holds, so a re-pick the page has not taken stays", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const { intake } = tab({
      extension,
      save: async () => Result.err({ kind: "unsaved" } as const),
    });
    await intake.pull();
    const again = repick(original, "<html>again</html>");
    extension.setPicks([again]);

    await intake.discard(id(1));

    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [original.captureId] },
    ]);
    expect(extension.picks()).toEqual([again]);
  });

  test("Retry while Discard waits for the extension saves nothing, and the pick goes once the extension drops it", async () => {
    const extension = picked(fakePick(1));
    const sending = deferred<true>();
    let failing = true;
    const { intake, uploads, draft } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "unsaved" } as const) : savedAs(pick)),
      discardSent: sending.promise,
    });
    await intake.pull();

    failing = false;
    const discarding = intake.discard(id(1));
    await intake.retry(id(1));
    sending.resolve(true);
    const discarded = await discarding;

    expect(discarded.isOk()).toBe(true);
    expect(uploads).toEqual([1]);
    expect(draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
    expect(intake.rows()).toEqual([]);
  });

  test("a second Discard while the first waits tells the extension nothing more", async () => {
    const extension = picked(fakePick(1));
    const sending = deferred<true>();
    const { intake } = tab({
      extension,
      save: async () => Result.err({ kind: "unsaved" } as const),
      discardSent: sending.promise,
    });
    await intake.pull();

    const discarding = intake.discard(id(1));
    const again = intake.discard(id(1));
    sending.resolve(true);
    await Promise.all([discarding, again]);

    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
    expect(intake.rows()).toEqual([]);
  });

  test("a pull while Discard waits for the extension does not save the pick", async () => {
    const extension = picked(fakePick(1));
    const sending = deferred<true>();
    const { intake, shown, uploads, draft } = tab({ extension, discardSent: sending.promise });
    shown.verified = false;
    await intake.pull();

    const discarding = intake.discard(id(1));
    shown.verified = true;
    await intake.pull();
    sending.resolve(true);
    await discarding;

    expect(uploads).toEqual([]);
    expect(draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
    expect(intake.rows()).toEqual([]);
  });

  test("Discard that the extension never answers brings the pick back as it failed, and Retry saves it", async () => {
    const extension = picked(fakePick(1));
    const sending = deferred<true>();
    let failing = true;
    const { intake, draft } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "busy" } as const) : savedAs(pick)),
      discardSent: sending.promise,
    });
    await intake.pull();

    const discarding = intake.discard(id(1));
    extension.setInstalled(false);
    sending.resolve(true);
    const discarded = await discarding;
    const afterDiscard = intake.rows();
    extension.setInstalled(true);
    failing = false;
    await intake.retry(id(1));

    expect(discarded.isErr() && discarded.error).toEqual({ kind: "stopped" });
    expect(afterDiscard).toEqual([
      { mfcItemId: id(1), title: "Item 1", state: "failed", reason: { kind: "busy" } },
    ]);
    expect(draft).toEqual(["item-1"]);
  });

  test("Discard of a pick the site's other address has since taken drops the row and says it was not discarded", async () => {
    const extension = picked(fakePick(1));
    const { intake } = tab({ extension, save: async () => Result.err({ kind: "busy" }) });
    await intake.pull();

    extension.giveElsewhere();
    const discarded = await intake.discard(id(1));

    expect(discarded.isErr() && discarded.error).toEqual({ kind: "gone" });
    expect(intake.rows()).toEqual([]);
    expect(extension.picks()).toHaveLength(1);
  });

  test("Discard that fails after another account signed in tells that account nothing", async () => {
    const extension = picked(fakePick(1));
    const sending = deferred<true>();
    const account = new AbortController();
    const { intake } = tab({
      extension,
      save: async () => Result.err({ kind: "busy" }),
      discardSent: sending.promise,
      account: account.signal,
    });
    await intake.pull();

    const discarding = intake.discard(id(1));
    account.abort();
    extension.setInstalled(false);
    sending.resolve(true);
    const discarded = await discarding;

    expect(discarded.isOk()).toBe(true);
    expect(intake.rows()).toEqual([]);
  });

  test("a pull whose take was read before Discard settled leaves the discarded pick alone", async () => {
    const extension = picked(fakePick(1));
    let failing = true;
    let delivered = Promise.resolve(true as const);
    const held = deferred<true>();
    const { intake, uploads, draft } = tab({
      extension,
      save: async (pick) => (failing ? Result.err({ kind: "busy" } as const) : savedAs(pick)),
      takeDelivered: () => delivered,
    });
    await intake.pull();

    failing = false;
    delivered = held.promise;
    const pulling = intake.pull();
    await until(() => extension.takes() === 2);
    const discarded = await intake.discard(id(1));
    held.resolve(true);
    await pulling;

    expect(discarded.isOk()).toBe(true);
    expect(uploads).toEqual([1]);
    expect(draft).toEqual([]);
    expect(intake.rows()).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
  });

  test("Discard while Retry saves does nothing, and the saved pick lands as a draft row", async () => {
    const extension = picked(fakePick(1));
    const holding = deferred<Saved>();
    let failing = true;
    const { intake, draft } = tab({
      extension,
      save: async () => (failing ? Result.err({ kind: "unsaved" } as const) : holding.promise),
    });
    await intake.pull();

    failing = false;
    const retrying = intake.retry(id(1));
    await intake.discard(id(1));
    const whileSaving = intake.rows();
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await retrying;

    expect(whileSaving).toEqual([{ mfcItemId: id(1), title: "Item 1", state: "saving" }]);
    expect(draft).toEqual(["item-1"]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
  });
});

describe("several Add tabs", () => {
  const busy = async () => Result.err({ kind: "busy" } as const);

  test("a tab leaves a pick another tab shows failed for that tab's Retry", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks });

    await first.intake.pull();
    await second.intake.pull();

    expect(second.uploads).toEqual([]);
    expect(second.intake.rows()).toEqual([]);
    expect(first.intake.rows()).toEqual([
      { mfcItemId: id(1), title: "Item 1", state: "failed", reason: { kind: "busy" } },
    ]);
    expect(extension.picks().map((pick) => pick.mfcItemId)).toEqual([1]);
  });

  test("a tab never shows a pick failed once any tab saved its Item, and its own Retry saves it", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    let failing = true;
    const first = tab({
      extension,
      locks,
      save: async (pick) => (failing ? Result.err({ kind: "busy" } as const) : savedAs(pick)),
    });
    const second = tab({ extension, locks });
    const failedButSaved = () => {
      const saved = new Set([...first.draft, ...second.draft]);
      return first.intake.rows().filter((row) => saved.has(`item-${row.mfcItemId}`));
    };

    await first.intake.pull();
    await second.intake.pull();
    await first.intake.pull();
    const afterPulls = failedButSaved();
    failing = false;
    await first.intake.retry(id(1));

    expect(afterPulls).toEqual([]);
    expect(first.intake.rows()).toEqual([]);
    expect([...first.draft, ...second.draft]).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab saves nothing another tab is discarding", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const sending = deferred<true>();
    const first = tab({ extension, locks, save: busy, discardSent: sending.promise });
    const second = tab({ extension, locks });
    await first.intake.pull();

    const discarding = first.intake.discard(id(1));
    await second.intake.pull();
    sending.resolve(true);
    const discarded = await discarding;

    expect(discarded.isOk()).toBe(true);
    expect(second.uploads).toEqual([]);
    expect(second.draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
    expect(first.intake.rows()).toEqual([]);
  });

  test("a take read before another tab's discard settled saves nothing when it arrives", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const held = deferred<true>();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks, takeDelivered: () => held.promise });
    await first.intake.pull();

    const pulling = second.intake.pull();
    await until(() => extension.takes() === 2);
    const discarded = await first.intake.discard(id(1));
    held.resolve(true);
    await pulling;

    expect(discarded.isOk()).toBe(true);
    expect(second.uploads).toEqual([]);
    expect(second.draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
  });

  test("a take read before another tab's discard settled saves nothing when that tab closed meanwhile", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const held = deferred<true>();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks, takeDelivered: () => held.promise });
    await first.intake.pull();

    const pulling = second.intake.pull();
    await until(() => extension.takes() === 2);
    const discarded = await first.intake.discard(id(1));
    first.close();
    held.resolve(true);
    await pulling;

    expect(discarded.isOk()).toBe(true);
    expect(second.uploads).toEqual([]);
    expect(second.draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-discarded", captureIds: [captureIdOf(1)] },
    ]);
  });

  test("a tab that waited for an Item's lock while another tab's Retry saved the pick reports it and never uploads it", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    let failing = true;
    const first = tab({
      extension,
      locks,
      save: async (pick) => (failing ? Result.err({ kind: "busy" } as const) : savedAs(pick)),
    });
    await first.intake.pull();
    const asked = deferred<true>();
    const decided = deferred<true>();
    const secondLocks = locks.tab();
    const second = tab({
      extension,
      locks: {
        tab: () => ({
          close: secondLocks.close,
          // The browser decides the Item's lock only once `decided` resolves.
          request: async (name: string, ...args: [Granted] | [{ ifAvailable: true }, Granted]) => {
            if (args.length === 1) return secondLocks.request(name, args[0]);
            asked.resolve(true);
            await decided.promise;
            return secondLocks.request(name, ...args);
          },
        }),
      },
    });

    const pulling = second.intake.pull();
    await asked.promise;
    failing = false;
    const retried = await first.intake.retry(id(1));
    first.close();
    decided.resolve(true);
    await pulling;

    expect(retried.isOk()).toBe(true);
    expect(first.draft).toEqual(["item-1"]);
    expect(second.uploads).toEqual([]);
    expect(second.draft).toEqual([]);
    expect(extension.acknowledged).toEqual([
      { type: "picks-saved", captureIds: [captureIdOf(1)] },
      { type: "picks-saved", captureIds: [captureIdOf(1)] },
    ]);
  });

  test("a tab leaves a pick another tab saved while the extension has yet to drop it", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({
      extension,
      locks,
      save: async (pick) => {
        // The report that follows this save never reaches the extension.
        extension.setInstalled(false);
        return savedAs(pick);
      },
    });
    const second = tab({ extension, locks, save: busy });
    await first.intake.pull();
    extension.setInstalled(true);

    await second.intake.pull();
    const secondRows = second.intake.rows();
    await first.intake.pull();

    expect(second.uploads).toEqual([]);
    expect(secondRows).toEqual([]);
    expect(first.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab keeps a re-pick it failed to save after its Retry saved the earlier capture", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    let saves = 0;
    let delivered = Promise.resolve(true as const);
    const held = deferred<true>();
    const first = tab({
      extension,
      locks,
      // The first save fails, Retry's is saved, and the re-pick's fails.
      save: async (pick) => {
        saves += 1;
        return saves === 2 ? savedAs(pick) : Result.err({ kind: "busy" } as const);
      },
      takeDelivered: () => delivered,
    });
    const second = tab({ extension, locks });
    await first.intake.pull();
    extension.setPicks([repick(original, "<html>again</html>")]);

    delivered = held.promise;
    const pulling = first.intake.pull();
    await until(() => extension.takes() === 2);
    await first.intake.retry(id(1));
    held.resolve(true);
    await pulling;
    await second.intake.pull();

    expect(first.uploads).toEqual([1, 1, 1]);
    expect(first.intake.rows().map((row) => row.state)).toEqual(["failed"]);
    expect(second.uploads).toEqual([]);
  });

  test("a tab keeps a re-pick it saved while the extension has yet to drop it, after its Retry saved the earlier capture", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    let saves = 0;
    let delivered = Promise.resolve(true as const);
    const held = deferred<true>();
    const first = tab({
      extension,
      locks,
      // The first save fails, Retry's is saved, and the re-pick's is saved but never reported.
      save: async (pick) => {
        saves += 1;
        if (saves === 1) return Result.err({ kind: "busy" } as const);
        if (saves === 3) extension.setInstalled(false);
        return savedAs(pick);
      },
      takeDelivered: () => delivered,
    });
    const second = tab({ extension, locks, save: busy });
    await first.intake.pull();
    extension.setPicks([repick(original, "<html>again</html>")]);

    delivered = held.promise;
    const pulling = first.intake.pull();
    await until(() => extension.takes() === 2);
    await first.intake.retry(id(1));
    held.resolve(true);
    await pulling;
    extension.setInstalled(true);
    await second.intake.pull();

    expect(first.draft).toEqual(["item-1", "item-1"]);
    expect(second.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([]);
  });

  test("a tab lets go of a pick it discarded, so another tab takes the Item's next pick", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks });
    await first.intake.pull();
    await first.intake.discard(id(1));

    extension.setPicks([repick(original, "<html>again</html>")]);
    await second.intake.pull();

    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab lets go of a failed pick the extension no longer holds, so another tab takes the Item's next pick", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks });
    await first.intake.pull();
    extension.setPicks([]);
    await first.intake.pull();

    extension.setPicks([repick(original, "<html>again</html>")]);
    await second.intake.pull();

    expect(first.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab lets go of a failed pick the extension no longer holds before another tab's queued pull takes the Item's next pick", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    let delivered = Promise.resolve(true as const);
    const held = deferred<true>();
    const first = tab({ extension, locks, save: busy, takeDelivered: () => delivered });
    const second = tab({ extension, locks });
    await first.intake.pull();
    extension.setPicks([]);

    delivered = held.promise;
    const pulling = first.intake.pull();
    await until(() => extension.takes() === 2);
    extension.setPicks([repick(original, "<html>again</html>")]);
    const secondPulling = second.intake.pull();
    held.resolve(true);
    await Promise.all([pulling, secondPulling]);

    expect(first.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("an unpick while Retry saves, then a failed save, drops the row and lets another tab take the Item's next pick", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    const answer = deferred<Saved>();
    let saves = 0;
    const first = tab({
      extension,
      locks,
      // The first save fails at once, and Retry's waits for `answer`.
      save: async () => {
        saves += 1;
        return saves === 1 ? Result.err({ kind: "busy" } as const) : answer.promise;
      },
    });
    const second = tab({ extension, locks });
    await first.intake.pull();

    const retrying = first.intake.retry(id(1));
    extension.setPicks([]);
    await first.intake.pull();
    answer.resolve(Result.err({ kind: "busy" }));
    await retrying;
    extension.setPicks([repick(original, "<html>again</html>")]);
    await second.intake.pull();

    expect(first.intake.rows()).toEqual([]);
    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab closed after it saved a pick the extension has yet to drop leaves the next tab to report it, never to upload it", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({
      extension,
      locks,
      save: async (pick) => {
        // The report that follows this save never reaches the extension.
        extension.setInstalled(false);
        return savedAs(pick);
      },
    });
    const second = tab({ extension, locks, save: busy });
    await first.intake.pull();
    first.close();
    extension.setInstalled(true);

    await second.intake.pull();

    expect(first.draft).toEqual(["item-1"]);
    expect(second.uploads).toEqual([]);
    expect(second.intake.rows()).toEqual([]);
    expect(extension.acknowledged).toEqual([{ type: "picks-saved", captureIds: [captureIdOf(1)] }]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab that saved a pick lets go of its Item before another tab's queued pull takes the Item's next pick", async () => {
    const original = fakePick(1);
    const extension = picked(original);
    const locks = fakeLocks();
    const holding = deferred<Saved>();
    const first = tab({ extension, locks, save: () => holding.promise });
    const second = tab({ extension, locks });

    const pulling = first.intake.pull();
    await until(() => first.uploads.length === 1);
    const secondPulling = second.intake.pull();
    extension.setPicks([repick(original, "<html>again</html>")]);
    holding.resolve(Result.ok({ itemId: "item-1" }));
    await Promise.all([pulling, secondPulling]);

    expect(first.draft).toEqual(["item-1"]);
    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a pick lock the browser refuses ends the pull, logs the defect and uploads nothing", async () => {
    const extension = picked(fakePick(1));
    const refused = new DOMException("The document is not fully active", "InvalidStateError");
    const { intake, uploads } = tab({
      extension,
      locks: {
        tab: () => ({
          request: async (name: string, ...args: [Granted] | [{ ifAvailable: true }, Granted]) => {
            if (args.length === 2) throw refused;
            return args[0]({ name, mode: "exclusive" });
          },
          close: () => {},
        }),
      },
    });
    const logged = spyOn(console, "error").mockImplementation(() => {});

    await intake.pull();
    const reported = logged.mock.calls.filter((call) => call.includes(refused));
    logged.mockRestore();

    expect(reported).toHaveLength(1);
    expect(uploads).toEqual([]);
    expect(intake.rows()).toEqual([]);
    expect(extension.picks().map((pick) => pick.mfcItemId)).toEqual([1]);
  });

  test("a tab closed while it uploads a pick leaves the pick for the next tab", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({ extension, locks, save: () => new Promise<Saved>(() => {}) });
    const second = tab({ extension, locks });

    void first.intake.pull();
    await until(() => first.uploads.length === 1);
    first.close();
    await second.intake.pull();

    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });

  test("a tab closed while it shows a failed pick leaves the pick for the next tab", async () => {
    const extension = picked(fakePick(1));
    const locks = fakeLocks();
    const first = tab({ extension, locks, save: busy });
    const second = tab({ extension, locks });

    await first.intake.pull();
    first.close();
    await second.intake.pull();

    expect(second.uploads).toEqual([1]);
    expect(second.draft).toEqual(["item-1"]);
    expect(extension.picks()).toEqual([]);
  });
});
