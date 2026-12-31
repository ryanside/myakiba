import type { MfcItemId } from "@myakiba/mfc/page";
import { useIsMutating, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { Result } from "better-result";
import { useEffect, useEffectEvent, useSyncExternalStore } from "react";
import * as z from "zod";
import { accountSlot } from "@/lib/account-storage";
import { AccountChanged } from "@/lib/errors/account-changed";
import { ApiRejected } from "@/lib/errors/api-rejected";
import { extensionBridge } from "@/lib/extension-bridge";
import type { TakenPick } from "@/lib/extension-bridge";
import { PICTURE_QUOTA_FULL, pickFailureOf } from "@/lib/pick-failure";
import type { PickFailure } from "@/lib/pick-failure";
import { app } from "@/lib/treaty-client";
import { call } from "../api";
import type { ApiFailure } from "../api";
import { collectionWriteFamilies, refreshResultFamilies } from "../catalog";
import { accountOf, defineCommand, rootedRead, useResourceMutation } from "../client";
import { createPickIntake, settledCaptures } from "../picks";
import type { PickContext, SettledCaptures } from "../picks";
import { inUploadSlot } from "../upload-slots";
import { refreshWarning } from "./item";
import { searches } from "./search";

type AddCommit = Parameters<typeof app.api.add.commit.post>[0];

export type AddChoices = Omit<AddCommit, "commitId">;

const COMMIT_BUSY = "You've added a lot of items this hour. Try again in a few minutes.";

export const add = {
  items: rootedRead("itemDatabase", {
    key: (itemIds: readonly string[]) => ["item-database-items", "add", itemIds] as const,
    load: async (itemIds: readonly string[]) =>
      itemIds.length === 0
        ? Result.ok({ items: [] })
        : call(app.api.add.items.get({ query: { ids: [...itemIds] } }), {
            fallback: "Failed to load the items to add",
          }),
    keepPrevious: () => true,
  }),
  search: searches.itemDatabase,
};

function commitFailureText(failure: ApiFailure): string {
  return ApiRejected.is(failure) && failure.status === 429 ? COMMIT_BUSY : failure.message;
}

const commitAddCommand = defineCommand({
  invalidates: ["wishlist", ...collectionWriteFamilies],
  persist: (commit: AddCommit) =>
    call(app.api.add.commit.post(commit), {
      fallback: "myakiba could not add these items. Try again.",
    }),
  // An account change skips this, so a late answer leaves the next account's commit alone.
  saved: async () => unansweredCommit.clear(),
  failureToast: (_commit, failure) => ({
    title: "Failed to add the items",
    ...(failure && { description: commitFailureText(failure) }),
  }),
});

function choicesKey(choices: AddChoices): string {
  const keys = new Set<string>();
  JSON.stringify(choices, (key, value) => {
    keys.add(key);
    return value;
  });
  // An array replacer writes only those keys, in that order, at every depth.
  return JSON.stringify(choices, [...keys].toSorted());
}

const RETRY_WINDOW_MS = 9 * 60 * 1000;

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

export function useCommitAdd(userId: string) {
  const mutationKey = ["add-commit", userId] as const;
  const commit = useResourceMutation(commitAddCommand, { mutationKey });
  const isPendingOnAnyPage = useIsMutating({ mutationKey }) > 0;
  const run = async (choices: AddChoices) => {
    const sent = unansweredOrNewCommit(userId, choices);
    unansweredCommit.write(userId, sent);
    return commit.run({ ...choices, commitId: sent.commitId });
  };
  return { run, isPendingOnAnyPage } as const;
}

type PickUpload = TakenPick & { readonly account: AbortSignal; readonly onSend: () => void };

const savePickCommand = defineCommand({
  invalidates: refreshResultFamilies,
  refetchBy: "background",
  refetchKeys: (_pick, saved) =>
    saved.saved === "refreshed" ? undefined : [{ queryKey: ["item-database-items"] }],
  persist: ({ mfcItemId, page, picture, account, onSend }: PickUpload) =>
    inUploadSlot(async () => {
      if (account.aborted) {
        return Result.err<never, AccountChanged | ApiFailure>(new AccountChanged());
      }
      onSend();
      return call(
        app.api["mfc-items"].post(picture ? { mfcItemId, page, picture } : { mfcItemId, page }),
        { fallback: "myakiba could not save this item." },
      );
    }),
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

const intakes = new WeakMap<
  AbortSignal,
  {
    readonly intake: ReturnType<typeof createPickIntake>;
    readonly toDraft: ReturnType<typeof savedItems>;
  }
>();

const settledInTab = new WeakMap<QueryClient, SettledCaptures>();

function settledOf(queryClient: QueryClient): SettledCaptures {
  const settled = settledInTab.get(queryClient) ?? settledCaptures();
  settledInTab.set(queryClient, settled);
  return settled;
}

function intakeOf(queryClient: QueryClient, account: AbortSignal) {
  const kept = intakes.get(account);
  if (kept !== undefined) return kept;
  const intake = createPickIntake({
    bridge: extensionBridge,
    // Browsers leave Web Locks out of insecure contexts.
    locks: navigator.locks ?? undefined,
    visible: () => document.visibilityState === "visible",
    account,
    settled: settledOf(queryClient),
  });
  const made = { intake, toDraft: savedItems() };
  intakes.set(account, made);
  return made;
}

export function usePickIntake({
  emailVerified,
  onSaved,
}: {
  readonly emailVerified: boolean;
  readonly onSaved: (itemIds: readonly string[]) => void;
}) {
  const savePick = useResourceMutation(savePickCommand);
  const queryClient = useQueryClient();
  const account = accountOf(queryClient);
  const { intake, toDraft } = intakeOf(queryClient, account);
  const context: PickContext = {
    emailVerified,
    onSaved: toDraft.send,
    save: (pick) => {
      // An account change drops a write that waits for the network, and its promise never settles.
      const dropped = Promise.withResolvers<Result<never, PickFailure>>();
      const drop = () => dropped.resolve(Result.err({ kind: "unsaved" }));
      account.addEventListener("abort", drop, { once: true });
      const upload = async () => {
        const onSend = () => account.removeEventListener("abort", drop);
        const saved = await savePick.run({ ...pick, account, onSend });
        return saved.mapError((failed) => pickFailureOf(failed.cause));
      };
      return Promise.race([upload(), dropped.promise]);
    },
  };
  const addToDraft = useEffectEvent(onSaved);
  useEffect(() => toDraft.receive((itemIds) => addToDraft(itemIds)), [toDraft]);
  const pull = useEffectEvent(() => {
    void intake.pull(context);
  });
  useEffect(() => {
    pull();
    window.addEventListener("focus", pull);
    document.addEventListener("visibilitychange", pull);
    return () => {
      window.removeEventListener("focus", pull);
      document.removeEventListener("visibilitychange", pull);
    };
  }, []);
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
