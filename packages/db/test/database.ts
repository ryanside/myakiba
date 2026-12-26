import { afterAll, afterEach } from "bun:test";
import { SQL } from "bun";
import { MAIN_SCHEMA } from "./main-schema";

/** staging's schema before Items had owners: main's without the retired tables, with the Add commits. */
const LEGACY_SCHEMA: readonly string[] = [
  ...MAIN_SCHEMA.filter((statement) => !/"(sync_session|data_transfer_import)/.test(statement)),
  `ALTER TABLE "item" ADD COLUMN "content_label" text, ADD COLUMN "mfc_rating_id" integer`,
  `CREATE TABLE "add_commit" (
    "user_id" text NOT NULL,
    "commit_id" uuid NOT NULL,
    "body_hash" text NOT NULL,
    "answer" jsonb,
    "created_at" timestamp DEFAULT now() NOT NULL
  )`,
  `ALTER TABLE "add_commit" ADD CONSTRAINT "add_commit_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action`,
  `CREATE UNIQUE INDEX "add_commit_user_id_commit_id_idx" ON "add_commit" USING btree ("user_id","commit_id")`,
];

// On a busy machine creating a database, or the checkpoint each DROP DATABASE waits for, takes seconds.
export const DATABASE_HOOK_TIMEOUT = 60_000;

type TestDatabase = { readonly name: string; readonly url: string; readonly sql: SQL };

/**
 * Databases on the TEST_DATABASE_URL server. A database from `create` is dropped after the test
 * that made it, and a template after the file. Each DROP DATABASE waits for a checkpoint, which
 * grows with every database still on disk.
 */
export function testDatabases() {
  const serverUrl = process.env.TEST_DATABASE_URL;
  if (!serverUrl) {
    throw new Error(
      "Set TEST_DATABASE_URL to a Postgres server this test can create databases on, such as postgres://test:test@127.0.0.1:5432/test",
    );
  }
  const server = new SQL({ url: serverUrl, max: 1 });
  const open: TestDatabase[] = [];
  const templates: string[] = [];
  const urlOf = (name: string) => {
    const url = new URL(serverUrl);
    url.pathname = `/${name}`;
    return url.toString();
  };
  const drop = async (name: string) => {
    await server.unsafe(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  };
  const dropOpen = async () => {
    for (const database of open.splice(0)) {
      await database.sql.close();
      await drop(database.name);
    }
  };

  afterEach(dropOpen, DATABASE_HOOK_TIMEOUT);
  afterAll(async () => {
    await dropOpen();
    for (const name of templates.splice(0)) await drop(name);
    await server.close();
  }, DATABASE_HOOK_TIMEOUT);

  const createDatabase = async (template?: string): Promise<TestDatabase> => {
    const name = `test_${crypto.randomUUID().replaceAll("-", "")}`;
    await server.unsafe(`CREATE DATABASE ${name}${template ? ` TEMPLATE ${template}` : ""}`);
    // Bun opens all of a pool's connections at once. The lock tests use three: a lock holder,
    // the migration and a watcher.
    return { name, url: urlOf(name), sql: new SQL({ url: urlOf(name), max: 3 }) };
  };

  return {
    async create(template?: string): Promise<TestDatabase> {
      const database = await createDatabase(template);
      open.push(database);
      return database;
    },
    /**
     * Postgres copies a template only while nothing is connected to it, so this closes it. It
     * returns a copy of the database `fill` wrote: autovacuum analyzes a database by the changes
     * it counted, and a copy starts with none, so the template keeps the catalog statistics `fill`
     * saw and every database made from it plans a catalog read the same way.
     */
    async legacyTemplate(
      fill: (sql: SQL) => Promise<void>,
      schema: readonly string[] = LEGACY_SCHEMA,
    ): Promise<string> {
      const filled = await createDatabase();
      templates.push(filled.name);
      try {
        await filled.sql`CREATE EXTENSION IF NOT EXISTS pg_trgm`;
        for (const statement of schema) await filled.sql.unsafe(statement);
        await fill(filled.sql);
      } finally {
        await filled.sql.close();
      }
      const copy = await createDatabase(filled.name);
      templates.push(copy.name);
      await copy.sql.close();
      return copy.name;
    },
  };
}

export async function snapshot(sql: SQL) {
  const tables = await sql<{ name: string }[]>`
    SELECT table_name AS name FROM information_schema.tables
    WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name
  `;
  const rows: Record<string, string> = {};
  for (const { name } of tables) {
    const [table] = await sql.unsafe<[{ rows: string }]>(
      `SELECT coalesce(string_agg(r, E'\\n' ORDER BY r), '') AS rows FROM (
        SELECT coalesce((
          SELECT jsonb_object_agg(c.key, c.value) FROM jsonb_each(to_jsonb(t)) c
          WHERE c.value <> 'null'::jsonb
        ), '{}')::text AS r
        FROM "${name}" t
      ) s`,
    );
    rows[name] = table.rows;
  }
  const columns = await sql`
    SELECT table_name, column_name, data_type, is_nullable, column_default
    FROM information_schema.columns WHERE table_schema = 'public'
    ORDER BY table_name, column_name
  `;
  const indexes = await sql`
    SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = 'public' ORDER BY indexname
  `;
  const constraints = await sql`
    SELECT conrelid::regclass::text AS table_name, conname, pg_get_constraintdef(oid) AS definition
    FROM pg_constraint WHERE connamespace = 'public'::regnamespace
    ORDER BY table_name, conname
  `;
  const triggers = await sql`
    SELECT c.relname AS table_name, t.tgname, pg_get_triggerdef(t.oid) AS definition
    FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal
    ORDER BY table_name, t.tgname
  `;
  const functions = await sql`
    SELECT p.proname, pg_get_functiondef(p.oid) AS definition FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND NOT EXISTS
      (SELECT 1 FROM pg_depend d WHERE d.classid = 'pg_proc'::regclass AND d.objid = p.oid AND d.deptype = 'e')
    ORDER BY p.proname
  `;
  return {
    rows,
    columns: [...columns],
    indexes: [...indexes],
    constraints: [...constraints],
    triggers: [...triggers],
    functions: [...functions],
  };
}
