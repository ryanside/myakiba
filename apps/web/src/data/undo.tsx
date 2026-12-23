import type { QueryClient } from "@tanstack/react-query";
import type { Deleted } from "@myakiba/contracts/trash/schema";
import { CommandKey } from "@/components/ui/command";
import { toast } from "@/components/ui/toast";
import { ApiNotFound } from "@/lib/errors/api-not-found";
import { ApiRejected } from "@/lib/errors/api-rejected";
import { isAppleKeyboard } from "@/lib/keyboard";
import { runWrite } from "./client";
import type { FailureToast } from "./client";
import { restoreTrashCommand } from "./resources/trash";
import type { Restore } from "./resources/trash";

const BUTTON_MS = 10_000;
/** A restore that answers sooner shows only its result. */
const QUICK_MS = 400;

/** What one delete did, and what to say once it is undone. */
type Words = {
  readonly title: string;
  readonly description: string;
  readonly undone: Omit<Restore, "body" | "noticeId">;
};

type Deletion = {
  /** Its toast's id. */
  readonly id: string;
  readonly queryClient: QueryClient;
  /** The server's answer, still to come while the delete is in flight. It is null when it failed. */
  readonly answer: Promise<(Words & { readonly batchId: string }) | null>;
  undoing: boolean;
  /** The notice of its last Undo when that one left something in Trash. */
  noticeId?: string;
};

/**
 * The deletes this tab can undo, in the order they were sent, so the keys take the newest from the
 * end. A delete joins when it is sent and leaves once it is undone or fails.
 */
let deletions: readonly Deletion[] = [];
/** Undos run one after another, since an Order Item goes back only into an Order that is back. */
let lastUndo: Promise<void> = Promise.resolve();

/** False once the deletion is undone, failed, or its account went away. */
const isKept = (deletion: Deletion) => deletions.includes(deletion);

function forget(deletion: Deletion) {
  deletions = deletions.filter((other) => other !== deletion);
}

/** Lets the keys reach the other deletes before one that cannot come back yet. */
function tryLast(deletion: Deletion) {
  deletions = [deletion, ...deletions.filter((other) => other !== deletion)];
  deletion.undoing = false;
}

/** A delete command's `sent`: the delete can be undone from the moment it is sent. */
export function offersUndo(wordsOf: (deleted: Deleted) => Words) {
  return (queryClient: QueryClient) => {
    const { promise, resolve } = Promise.withResolvers<Awaited<Deletion["answer"]>>();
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

const loadingIdOf = ({ id }: Deletion) => `${id}:restoring`;

async function restoreAfter(earlier: Promise<void>, deletion: Deletion) {
  await earlier;
  if (!isKept(deletion)) return;
  const loadingId = loadingIdOf(deletion);
  const slow = setTimeout(() => {
    if (isKept(deletion))
      toast.add({ id: loadingId, type: "loading", title: "Restoring…", timeout: 0 });
  }, QUICK_MS);
  const answer = await deletion.answer;
  // The delete said so itself when it failed.
  if (answer !== null && isKept(deletion)) await restoreBatch(deletion, answer);
  clearTimeout(slow);
  toast.close(loadingId);
}

async function restoreBatch(
  deletion: Deletion,
  { batchId, undone }: NonNullable<Awaited<Deletion["answer"]>>,
) {
  const noticeId = `${deletion.id}:notice:${crypto.randomUUID()}`;
  const saved = await runWrite(
    deletion.queryClient,
    restoreTrashCommand,
    { body: { batchId }, ...undone, noticeId },
    { onFailed: (_input, shown, failure) => undoFailed(deletion, shown, failure) },
  );
  if (saved.isErr() || !isKept(deletion)) return;
  if (saved.value.left.length > 0) tryLast(deletion);
  else forget(deletion);
  // After the result's toast, so focus on Undo moves there and not off the page.
  toast.close(deletion.id);
  if (deletion.noticeId !== undefined) toast.close(deletion.noticeId);
  deletion.noticeId = noticeId;
}

function undoFailed(deletion: Deletion, shown: FailureToast, failure: Error | null) {
  const gone = ApiNotFound.is(failure);
  if (gone) forget(deletion);
  else if (ApiRejected.is(failure) && failure.status === 409) tryLast(deletion);
  else deletion.undoing = false;
  toast.add({
    ...shown,
    id: deletion.id,
    type: "error",
    ...(!gone && { actionProps: { children: "Try again", onClick: () => undo(deletion) } }),
  });
}

/** Undoes the newest delete left and answers whether there was one. */
export function undoNewest(): boolean {
  const newest = deletions.findLast(({ undoing }) => !undoing);
  if (newest === undefined) return false;
  undo(newest);
  return true;
}

/**
 * Forgets every delete and takes its toasts away, for when the signed-in account goes away. An Undo
 * still waiting never starts, and one whose delete never gets an answer holds up no later one.
 */
export function forgetDeletions() {
  for (const deletion of deletions) {
    toast.close(deletion.id);
    toast.close(loadingIdOf(deletion));
  }
  deletions = [];
  lastUndo = Promise.resolve();
}
