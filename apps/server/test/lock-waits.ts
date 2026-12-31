import { sql } from "drizzle-orm";
import type { Tx } from "@myakiba/db/tx";

function failAfterFourSeconds() {
  const deadline = Date.now() + 4000;
  return () => {
    if (Date.now() > deadline) throw new Error("The queries never waited on a lock");
    return false;
  };
}

export async function waitForLockWaits(
  count: number,
  finished: () => boolean = failAfterFourSeconds(),
) {
  const { db } = await import("@myakiba/db/client");
  while (!finished()) {
    const [waiting] = await db.execute<{ count: number }>(
      // The pg_stat_activity view joins two catalogs, which doubles the cost of each poll.
      sql`SELECT count(*)::int AS count FROM pg_stat_get_activity(NULL)
        WHERE wait_event_type = 'Lock'
          AND datid = (SELECT oid FROM pg_database WHERE datname = current_database())`,
    );
    if (waiting && waiting.count >= count) return;
    await Bun.sleep(1);
  }
}

export async function holdOpen(write: (tx: Tx) => PromiseLike<object>) {
  const { db } = await import("@myakiba/db/client");
  const written = Promise.withResolvers<null>();
  const commit = Promise.withResolvers<null>();
  const open = db.transaction(async (tx) => {
    await write(tx);
    written.resolve(null);
    await commit.promise;
  });
  await Promise.race([written.promise, open]);
  return async () => {
    commit.resolve(null);
    await open;
  };
}
