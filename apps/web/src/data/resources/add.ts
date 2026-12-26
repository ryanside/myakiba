import type { MfcItemId } from "@myakiba/mfc/page";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import * as z from "zod";
import { accountSlot } from "@/lib/account-storage";
import { ApiRejected } from "@/lib/errors/api-rejected";
import { ApiUnreachable } from "@/lib/errors/api-unreachable";
import { extensionBridge } from "@/lib/extension-bridge";
import type { TakenPick } from "@/lib/extension-bridge";
import { PICTURE_QUOTA_FULL, pickFailureOf } from "@/lib/pick-failure";
import { useShownAccount, useSignedInAccount } from "@/lib/signed-in-account";
import { app } from "@/lib/treaty-client";
import { call } from "../api";
import type { ApiFailure } from "../api";
import { collectionWriteFamilies, refreshResultFamilies } from "../catalog";
import { accountOf, defineCommand, rootedRead, useResourceMutation } from "../client";
import { createPickIntake } from "../picks";
import type { PickContext } from "../picks";
import { inUploadSlot } from "../upload-slots";
import { refreshWarning } from "./item";
import { searches } from "./search";

type AddCommit = Parameters<typeof app.api.add.commit.post>[0];

/** What the Add page chose. Each Add click gets its own `commitId`. */
export type AddChoices = Omit<AddCommit, "commitId">;

const COMMIT_BUSY = "You've added a lot of items this hour. Try again in a few minutes.";

export const add = {
  /** Row details and badges for the draft's Items. Ids the server no longer has are left out. */
  items: rootedRead("itemDatabase", {
    key: (itemIds: readonly string[]) => ["item-database-items", "add", itemIds] as const,
    load: async (itemIds: readonly string[]) =>
      itemIds.length === 0
        ? Result.ok({ items: [] })
        : call(app.api.add.items.get({ query: { ids: [...itemIds] } }), {
            fallback: "Failed to load the items to add",
          }),
    // Rows already on the page keep their pictures while a new row's summary loads.
    keepPrevious: () => true,
  }),
  search: searches.itemDatabase,
};

/** The commit's own text for a server answer, except that a full hourly budget gets Add's wording. */
function commitFailureText(failure: ApiFailure): string {
  return ApiRejected.is(failure) && failure.status === 429 ? COMMIT_BUSY : failure.message;
}

const commitAddCommand = defineCommand({
  invalidates: ["wishlist", ...collectionWriteFamilies],
  persist: (commit: AddCommit) =>
    call(app.api.add.commit.post(commit), {
      fallback: "myakiba could not add these items. Try again.",
    }),
  failureToast: (_commit, failure) => ({
    title: "Failed to add the items",
    ...(failure && { description: commitFailureText(failure) }),
  }),
});

/** Reads the same for the same choices, whatever order their properties were built in. */
function choicesKey(choices: AddChoices): string {
  const keys = new Set<string>();
  JSON.stringify(choices, (key, value) => {
    keys.add(key);
    return value;
  });
  // An array replacer writes only those keys, in that order, at every depth.
  return JSON.stringify(choices, [...keys].toSorted());
}

/**
 * How long a retry keeps an unanswered commit's `commitId`, from its first send. The server answers
 * an id at most once for 10 minutes from when it first sees it, then writes again for it as for a
 * new id, so an older id is worth no more than a new one. The spare minute is for the retry's trip.
 */
const RETRY_WINDOW_MS = 9 * 60 * 1000;

/** The last click that got no answer, so a retry after a reload is still that click. */
const unansweredCommit = accountSlot(
  "add-commit",
  z.object({ choices: z.string(), commitId: z.uuid(), expiresAt: z.number() }),
);

function unansweredOrNewCommit(userId: string, choices: AddChoices) {
  const key = choicesKey(choices);
  const now = Date.now();
  const unanswered = unansweredCommit.read(userId);
  return unanswered?.choices === key && unanswered.expiresAt > now
    ? unanswered
    : { choices: key, commitId: crypto.randomUUID(), expiresAt: now + RETRY_WINDOW_MS };
}

/**
 * The Add click. Sending the same choices again after a click that got no answer is a retry of
 * that click, after a reload too, so it keeps its `commitId` and the server answers it at most
 * once. A saved click, new choices or the end of the retry window start a new commit.
 */
export function useCommitAdd(userId: string) {
  const mutationKey = ["add-commit", userId] as const;
  const commit = useResourceMutation(commitAddCommand, { mutationKey });
  const account = accountOf(useQueryClient());
  const isPendingOnAnyPage = useIsMutating({ mutationKey }) > 0;
  const run = async (choices: AddChoices) => {
    const sent = unansweredOrNewCommit(userId, choices);
    unansweredCommit.write(userId, sent);
    const committed = await commit.run({ ...choices, commitId: sent.commitId });
    // An answer can come after another account's click, or a later click of this one, took the slot.
    const answers = () => unansweredCommit.read(userId)?.commitId === sent.commitId;
    if (committed.isOk() && !account.aborted && answers()) unansweredCommit.clear();
    return committed;
  };
  return { run, isPendingOnAnyPage } as const;
}

const PICK_NOT_SAVED = "myakiba could not save this item.";

const accountGone = (): Awaited<ReturnType<typeof uploadPick>> => {
  const cause = new Error("another account signed in");
  return Result.err(new ApiUnreachable({ cause, message: PICK_NOT_SAVED }));
};

const uploadPick = ({ mfcItemId, page, picture }: TakenPick) =>
  call(app.api["mfc-items"].post(picture ? { mfcItemId, page, picture } : { mfcItemId, page }), {
    fallback: PICK_NOT_SAVED,
  });

type PickUpload = TakenPick & {
  /** Uploads the pick, or answers at once when its account is gone. */
  readonly send: () => ReturnType<typeof uploadPick>;
};

const savePickCommand = defineCommand({
  invalidates: refreshResultFamilies,
  refetchBy: "background",
  refetchKeys: (_pick, saved) =>
    saved.saved === "refreshed" ? undefined : [{ queryKey: ["item-database-items"] }],
  persist: ({ send }: PickUpload) => inUploadSlot(send),
  warningToast: ({ mfcItemId }, saved) => {
    if (saved.saved !== "created") return refreshWarning(mfcItemId, saved);
    return saved.picture === "over_quota"
      ? {
          id: "picture-quota",
          title: "Saved without pictures",
          description: `${PICTURE_QUOTA_FULL}, so new items are saved without them.`,
          timeout: 0,
        }
      : undefined;
  },
  failureToast: (_pick, failure) =>
    pickFailureOf(failure).kind === "full"
      ? {
          title: "Your Item Database is full",
          description: "One account can hold 20,000 Items. Your picks stay in the extension.",
        }
      : undefined,
});

/**
 * Hands each saved Item to the Add page showing now, whichever page started its save, and keeps
 * the Items saved while no Add page shows for the next one.
 */
function savedItems() {
  let draft: ((itemIds: readonly string[]) => void) | undefined;
  const unsent: string[] = [];
  return {
    send: (itemIds: readonly string[]) => {
      if (draft === undefined) unsent.push(...itemIds);
      else draft(itemIds);
    },
    receive: (onSaved: (itemIds: readonly string[]) => void) => {
      draft = onSaved;
      if (unsent.length > 0) onSaved(unsent.splice(0));
      return () => {
        if (draft === onSaved) draft = undefined;
      };
    },
  };
}

type AccountIntake = {
  readonly intake: ReturnType<typeof createPickIntake>;
  readonly toDraft: ReturnType<typeof savedItems>;
  readonly account: AbortSignal;
  /** Resolves when the account goes away. */
  readonly gone: Promise<void>;
};

/**
 * The signed-in account's intake, which lives until another account signs in or the tab closes. So
 * the picks a tab holds stay its own while the user is on another page, and the Add page shows them
 * on return.
 */
const intakes = new WeakMap<AbortSignal, AccountIntake>();

function intakeOf(queryClient: QueryClient): AccountIntake {
  const account = accountOf(queryClient);
  const kept = intakes.get(account);
  if (kept !== undefined) return kept;
  const intake = createPickIntake({
    bridge: extensionBridge,
    // Browsers leave Web Locks out of insecure contexts.
    locks: navigator.locks ?? undefined,
    visible: () => document.visibilityState === "visible",
    account,
  });
  const gone = new Promise<void>((resolve) => {
    account.addEventListener("abort", () => resolve());
  });
  const made = { intake, toDraft: savedItems(), account, gone };
  intakes.set(account, made);
  return made;
}

/** Pulls the extension's picks while this tab shows and saves each into the Item Database. */
export function usePickIntake({
  emailVerified,
  onSaved,
}: {
  readonly emailVerified: boolean;
  /** Adds the saved Items to the draft. */
  readonly onSaved: (itemIds: readonly string[]) => void;
}) {
  const savePick = useResourceMutation(savePickCommand);
  const { intake, toDraft, account, gone } = intakeOf(useQueryClient());
  const context: PickContext = {
    emailVerified,
    onSaved: toDraft.send,
    save: async (pick) => {
      let answer: ReturnType<typeof uploadPick> | undefined;
      const send = () => {
        if (!account.aborted) answer = uploadPick(pick);
        return answer ?? Promise.resolve(accountGone());
      };
      // A write still waiting for the network when its account goes away never answers.
      await Promise.race([savePick.run({ ...pick, send }), gone]);
      // The server's own answer, because an Item it saved is saved whoever is signed in by now.
      try {
        const saved = await (answer ?? accountGone());
        return saved.mapError(pickFailureOf);
      } catch (error) {
        // The command has reported the defect.
        return Result.err(pickFailureOf(error));
      }
    },
  };
  const addToDraft = useEffectEvent(onSaved);
  useEffect(() => toDraft.receive((itemIds) => addToDraft(itemIds)), [toDraft]);
  // A pull never rejects, so starting it from a listener loses nothing.
  const pull = useEffectEvent(() => {
    void intake.pull(context);
  });
  // After a sign-out the page stays up for a moment. A pick it took then would be nobody's.
  const isSignedIn = useSignedInAccount() === useShownAccount();
  useEffect(() => {
    if (!isSignedIn) return;
    pull();
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, [isSignedIn]);
  const rows = useSyncExternalStore(intake.subscribe, intake.rows);
  const stopped = useSyncExternalStore(intake.subscribe, intake.stopped);
  const answered = useSyncExternalStore(intake.subscribe, intake.answered);
  return {
    rows,
    stopped,
    answered,
    retry: (mfcItemId: MfcItemId) => intake.retry(mfcItemId, context),
    discard: intake.discard,
  } as const;
}
