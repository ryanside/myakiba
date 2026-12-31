import { createHash } from "node:crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { Result, panic } from "better-result";
import { addCommit } from "@myakiba/db/schema/figure";
import type { Tx } from "@myakiba/db/tx";
import type { JsonValue } from "@myakiba/utils/parse-json";
import { CommitIdReused } from "./errors/commit-id-reused";

const expired = sql`${addCommit.createdAt} <= now() - interval '10 minutes'`;

type CommitKey = { readonly userId: string; readonly commitId: string };

type Commit = {
  readonly userId: string;
  readonly commitId: string | undefined;
  readonly operation: "add.commit" | "lists.create" | "orders.split";
  readonly choices: object;
};

// Add hashes its choices alone, as the records an older server saved do.
const hashOf = ({ operation, choices }: Commit) =>
  createHash("sha256")
    .update(JSON.stringify(operation === "add.commit" ? choices : { operation, choices }))
    .digest("hex");

const keyOf = ({ userId, commitId }: CommitKey) =>
  and(eq(addCommit.userId, userId), eq(addCommit.commitId, commitId));

async function sweepExpired(tx: Tx, userId: string) {
  const stale = tx
    .select({ commitId: addCommit.commitId })
    .from(addCommit)
    .where(and(eq(addCommit.userId, userId), expired))
    .for("update", { skipLocked: true });
  await tx
    .delete(addCommit)
    .where(and(eq(addCommit.userId, userId), inArray(addCommit.commitId, stale)));
}

export async function commitOnce<T extends NonNullable<JsonValue>, E>(
  tx: Tx,
  commit: Commit,
  write: () => Promise<Result<T, E>>,
  /** Whether what the first send made is still there. A create sent again after that is a new one. */
  stands: (answer: T) => Promise<boolean> = async () => true,
): Promise<Result<{ readonly answer: T; readonly repeated: boolean }, E | CommitIdReused>> {
  const { userId, commitId } = commit;
  if (commitId === undefined) {
    const written = await write();
    return written.map((answer) => ({ answer, repeated: false }));
  }
  const key = { userId, commitId };
  const bodyHash = hashOf(commit);
  // ON CONFLICT DO UPDATE locks a live record too, so no sweep deletes it before it is read.
  const claimed = await tx
    .insert(addCommit)
    .values({ ...key, bodyHash })
    .onConflictDoUpdate({
      target: [addCommit.userId, addCommit.commitId],
      set: { bodyHash, answer: null, createdAt: sql`now()` },
      setWhere: expired,
    })
    .returning({ commitId: addCommit.commitId });
  await sweepExpired(tx, userId);

  if (claimed.length === 0) {
    const [earlier] = await tx
      .select({ bodyHash: addCommit.bodyHash, answer: addCommit.answer })
      .from(addCommit)
      .where(keyOf(key));
    if (!earlier || earlier.answer === null)
      panic(
        `${commit.operation} ${commitId} has a live record without an answer, but a record commits only with its answer`,
      );
    if (earlier.bodyHash !== bodyHash) return Result.err(new CommitIdReused());
    const answer = earlier.answer as T;
    if (await stands(answer)) return Result.ok({ answer, repeated: true });
  }

  const written = await write();
  if (written.isErr()) return written;
  await tx
    .update(addCommit)
    .set({ answer: written.value, createdAt: sql`now()` })
    .where(keyOf(key));
  return Result.ok({ answer: written.value, repeated: false });
}
