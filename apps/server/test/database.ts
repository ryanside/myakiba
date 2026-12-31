import { afterAll } from "bun:test";
import { SQL } from "bun";
import { installOwnerGuards } from "@myakiba/db/owner-guards";
import { disconnect, sharedTemplate } from "@myakiba/db/test/template";

// DROP DATABASE waits for a checkpoint, which takes seconds on a busy machine.
const DROP_TIMEOUT = 60_000;

async function applySchema(url: string) {
  const [{ generateDrizzleJson, generateMigration }, authSchema, figureSchema] = await Promise.all([
    import("drizzle-kit/api"),
    import("@myakiba/db/schema/auth"),
    import("@myakiba/db/schema/figure"),
  ]);
  const statements = await generateMigration(
    generateDrizzleJson({}),
    generateDrizzleJson({ ...authSchema, ...figureSchema }),
  );
  const sql = new SQL({ url, max: 1 });
  try {
    await sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
    for (const statement of statements) await sql.unsafe(statement);
    await installOwnerGuards(sql);
    return `${statements.length} statements`;
  } finally {
    await sql.close();
  }
}

export async function createTestDatabase() {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) {
    throw new Error(
      "Set TEST_DATABASE_URL to a Postgres server this test can create databases on, such as postgres://test:test@127.0.0.1:5432/test",
    );
  }
  const urlOf = (name: string) => {
    const url = new URL(serverUrl);
    url.pathname = `/${name}`;
    return url.toString();
  };
  const databaseName = `test_${crypto.randomUUID().replaceAll("-", "")}`;
  // Bun opens all of a pool's connections at once, ten by default. Four of these files run beside
  // three of packages/db's on a server that takes 100, so this pool opens only the one it needs.
  const server = new SQL({ url: serverUrl, max: 1 });
  let template: Awaited<ReturnType<typeof sharedTemplate>>;
  try {
    template = await sharedTemplate(server, "migrated", (name) => applySchema(urlOf(name)));
  } catch (error) {
    await server.close();
    throw error;
  }
  await server.unsafe(
    `CREATE DATABASE ${databaseName} TEMPLATE ${template.name} STRATEGY FILE_COPY`,
  );
  process.env.DATABASE_URL = urlOf(databaseName);
  const { customPlanDb, db } = await import("@myakiba/db/client");

  afterAll(async () => {
    await db.$client.close();
    await customPlanDb.$client.close();
    await disconnect(server, databaseName);
    await server.unsafe(`DROP DATABASE IF EXISTS ${databaseName} WITH (FORCE)`);
    await template.release();
    await server.close();
  }, DROP_TIMEOUT);
  return db;
}

type Database = Awaited<ReturnType<typeof createTestDatabase>>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export async function writeUnguarded(
  db: Database,
  write: (tx: Transaction) => PromiseLike<object>,
) {
  await db.transaction(async (tx) => {
    await tx.execute("SET LOCAL session_replication_role = replica");
    await write(tx);
  });
}

/** Lets one connection write many rows it knows are valid without a guard and a key check for each. */
export async function withoutTriggers(connection: SQL, write: () => Promise<void>) {
  await connection`SET session_replication_role = replica`;
  await write();
  await connection`SET session_replication_role = origin`;
}
