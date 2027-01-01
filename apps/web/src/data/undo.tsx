import type { QueryClient } from "@tanstack/react-query";
import type { Deleted } from "@myakiba/contracts/trash/schema";
import { CommandKey } from "@/components/ui/command";
import { toast } from "@/components/ui/toast";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { ApiRejected } from "@/lib/errors/api-rejected";
import { isAppleKeyboard } from "@/lib/keyboard";
import { runWrite } from "./client";
import type { FailureToast } from "./client";
import { restoreTrashCommand, VIEW_TRASH } from "./resources/trash";
import type { Restore } from "./resources/trash";

const BUTTON_MS = 10_000;
const QUICK_MS = 400;

type Words = {
  readonly title: string;
  readonly description: string | undefined;
  readonly undone: Omit<Restore, "body" | "noticeId">;
};

type Answer = Words & { readonly batchId: string };

type Deletion = {
  readonly id: string;
  readonly queryClient: QueryClient;
  readonly answer: Promise<Answer | null>;
  undoing: boolean;
  noticeId?: string;
};

let deletions: readonly Deletion[] = [];
let lastUndo: Promise<void> = Promise.resolve();

const isKept = (deletion: Deletion) => deletions.includes(deletion);

function forget(deletion: Deletion) {
  deletions = deletions.filter((other) => other !== deletion);
}

function tryLast(deletion: Deletion) {
  deletions = [deletion, ...deletions.filter((other) => other !== deletion)];
  deletion.undoing = false;
}

export function offersUndo(wordsOf: (deleted: Deleted) => Words) {
  return (queryClient: QueryClient) => {
    const { promise, resolve } = Promise.withResolvers<Answer | null>();
    const deletion: Deletion = {
      id: `undo:${crypto.randomUUID()}`,
      queryClient,
      answer: promise,
      undoing: false,
    };
    deletions = [...deletions, deletion];
    return (deleted: Deleted | null) => {
      if (deleted === null || !isKept(deletion)) {
        forget(deletion);
        resolve(null);
        return;
      }
      const words = wordsOf(deleted);
      resolve({ ...words, batchId: deleted.batchId });
      if (!deletion.undoing) offerUndo(deletion, deleted, words);
    };
  };
}

function offerUndo(deletion: Deletion, { trashed }: Deleted, { title, description }: Words) {
  const apple = isAppleKeyboard();
  toast.add({
    id: deletion.id,
    type: trashed > 0 ? "trash" : "success",
    title,
    description,
    timeout: BUTTON_MS,
    data: { primaryAction: true },
    actionProps: {
      "aria-keyshortcuts": apple ? "Meta+Z" : "Control+Z",
      onClick: () => undo(deletion),
      children: (
        <>
          Undo
          <span aria-hidden="true" className="flex items-center gap-0.5 pointer-coarse:hidden">
            {[apple ? "⌘" : "Ctrl", "Z"].map((key) => (
              <CommandKey key={key} className="bg-primary-foreground/15 text-inherit">
                {key}
              </CommandKey>
            ))}
          </span>
        </>
      ),
    },
  });
}

function undo(deletion: Deletion) {
  if (deletion.undoing || !isKept(deletion)) return;
  deletion.undoing = true;
  lastUndo = restoreAfter(lastUndo, deletion);
}

async function restoreAfter(earlier: Promise<void>, deletion: Deletion) {
  await earlier;
  if (!isKept(deletion)) return;
  const loadingId = `${deletion.id}:restoring`;
  const slow = setTimeout(() => {
    if (isKept(deletion))
      toast.add({ id: loadingId, type: "loading", title: "Restoring…", timeout: 0 });
  }, QUICK_MS);
  const answer = await deletion.answer;
  if (answer !== null && isKept(deletion)) await restoreBatch(deletion, answer);
  clearTimeout(slow);
  toast.close(loadingId);
}

type ShownNotice = { readonly id: string; readonly isPartial: boolean };

async function restoreShowingNotice(
  deletion: Deletion,
  { batchId, undone }: Answer,
): Promise<ShownNotice | null> {
  const noticeId = `${deletion.id}:notice:${crypto.randomUUID()}`;
  const saved = await runWrite(
    deletion.queryClient,
    restoreTrashCommand,
    { body: { batchId }, ...undone, noticeId },
    {
      onFailed: ({ isInTrash }, shown, failure) => undoFailed(deletion, shown, failure, isInTrash),
    },
  );
  return saved.isOk() ? { id: noticeId, isPartial: saved.value.left.length > 0 } : null;
}

function closeToastsBehind(notice: ShownNotice, deletion: Deletion) {
  toast.close(deletion.id);
  if (deletion.noticeId !== undefined) toast.close(deletion.noticeId);
  deletion.noticeId = notice.id;
}

async function restoreBatch(deletion: Deletion, answer: Answer) {
  const notice = await restoreShowingNotice(deletion, answer);
  if (notice === null || !isKept(deletion)) return;
  if (notice.isPartial) tryLast(deletion);
  else forget(deletion);
  closeToastsBehind(notice, deletion);
}

function undoFailed(
  deletion: Deletion,
  shown: FailureToast,
  failure: Error | null,
  isInTrash?: true,
) {
  const failed = { ...shown, id: deletion.id, type: "error" };
  if (ApiNotFound.is(failure)) {
    forget(deletion);
    toast.add(failed);
    return;
  }
  const status = ApiRejected.is(failure) ? failure.status : undefined;
  if (status === 409) tryLast(deletion);
  else deletion.undoing = false;
  if (isInTrash && status === 429) {
    toast.add(failed);
    return;
  }
  toast.add({
    ...failed,
    ...(isInTrash && status === 409
      ? { data: VIEW_TRASH }
      : { actionProps: { children: "Try again", onClick: () => undo(deletion) } }),
  });
}

export function undoNewest(): boolean {
  const newest = deletions.findLast(({ undoing }) => !undoing);
  if (newest === undefined) return false;
  undo(newest);
  return true;
}

export function forgetDeletions() {
  deletions = [];
  lastUndo = Promise.resolve();
}
