import path from "node:path";
import type { SQL } from "bun";

const ROOT = path.join(import.meta.dir, "../../..");
const SCHEMA_INPUTS = [
  "bun.lock",
  "package.json",
  "packages/db/*.{ts,json}",
  "packages/db/{src,test}/**/*.{ts,sql}",
  "packages/db/test/bun-as-node/node",
  "packages/{contracts,env}/src/**/*.ts",
  "apps/server/test/database.ts",
];

async function hashOfInputs(server: SQL): Promise<string> {
  const [connected] = await server`SELECT current_database() AS name`;
  const files = SCHEMA_INPUTS.flatMap((pattern) => [...new Bun.Glob(pattern).scanSync(ROOT)]);
  const hasher = new Bun.CryptoHasher("sha256").update(`${Bun.version}\0${connected.name}`);
  for (const file of files.toSorted()) {
    hasher.update(`\0${file}\0`).update(await Bun.file(path.join(ROOT, file)).bytes());
  }
  return hasher.digest("hex").slice(0, 32);
}

const exists = async (server: SQL, name: string) => {
  const found = await server`SELECT 1 FROM pg_database WHERE datname = ${name}`;
  return found.length > 0;
};

/**
 * Ends every connection to a database and waits, for a second at most, until the server is rid of
 * them. Postgres sleeps 100 ms when it drops, renames or copies a database a connection is leaving.
 */
export async function disconnect(server: SQL, name: string) {
  for (let checks = 0; checks < 1000; checks += 1) {
    const open = await server`
      SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = ${name}
    `;
    if (open.length === 0) return;
    await Bun.sleep(1);
  }
}

/**
 * A database that every test file running now clones, so one file fills it and the rest copy it.
 * Files hold a shared lock on it while they run, and the last one to let go drops it. Its name is
 * its kind and a hash of what fills it, so suites and checkouts with other code never share one. The
 * database this connection is on counts too, because an advisory lock holds only within one.
 */
export async function sharedTemplate(
  server: SQL,
  kind: string,
  fill: (databaseName: string) => Promise<string>,
) {
  const name = `test_template_${kind}_${await hashOfInputs(server)}`;
  await server`SELECT pg_advisory_lock_shared(hashtextextended(${name}, 0))`;
  if (!(await exists(server, name))) {
    // A lock of its own, so the files that wait for the fill go on once it is done, not once its file is.
    await server`SELECT pg_advisory_lock(hashtextextended(${name}, 1))`;
    const unfinished = `test_${crypto.randomUUID().replaceAll("-", "")}`;
    try {
      if (!(await exists(server, name))) {
        await server.unsafe(`CREATE DATABASE ${unfinished}`);
        const report = await fill(unfinished);
        await disconnect(server, unfinished);
        await server.unsafe(
          `COMMENT ON DATABASE ${unfinished} IS '${report.replaceAll("'", "''")}'`,
        );
        await server.unsafe(`ALTER DATABASE ${unfinished} RENAME TO ${name}`);
      }
    } catch (error) {
      // The worker runs its other files on after this one fails, so its locks would keep every other file waiting.
      await server.unsafe(`DROP DATABASE IF EXISTS ${unfinished} WITH (FORCE)`);
      await server`SELECT pg_advisory_unlock_shared(hashtextextended(${name}, 0))`;
      throw error;
    } finally {
      await server`SELECT pg_advisory_unlock(hashtextextended(${name}, 1))`;
    }
  }
  const [filled] = await server<{ report: string | null }[]>`
    SELECT shobj_description(oid, 'pg_database') AS report FROM pg_database WHERE datname = ${name}
  `;
  return {
    name,
    /** What fill returned, whichever file ran it. */
    report: filled?.report ?? "",
    async release() {
      await server`SELECT pg_advisory_unlock_shared(hashtextextended(${name}, 0))`;
      const [last] = await server<{ locked: boolean }[]>`
        SELECT pg_try_advisory_lock(hashtextextended(${name}, 0)) AS locked
      `;
      if (last?.locked) await server.unsafe(`DROP DATABASE IF EXISTS ${name}`);
    },
  };
}
