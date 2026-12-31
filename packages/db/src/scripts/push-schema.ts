import process from "node:process";
import { SQL } from "bun";
import dotenv from "dotenv";
import { makeAccountsUnique, refuseSharedSignIns } from "../account-key/migrate";
import { installOwnerGuards } from "../item-ownership/guards";
import { migrateItemOwnership } from "../item-ownership/migrate";
import { migratePaid } from "../paid/migrate";
import { migrateOrderPaid, writeOrderPaidMigratedComment } from "../paid/order-paid";
import { migrateReleasePrecision } from "../release-precision/migrate";
import { enforceUserFormats } from "../user-formats/migrate";

dotenv.config({
  path: "../../apps/server/.env",
});

const SUCCESS_MESSAGES = ["Changes applied", "No changes detected"] as const;

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL is required to push the database schema");
}

function stop(lines: readonly string[]): never {
  console.error(["", ...lines, ""].join("\n"));
  process.exit(1);
}

async function attempt<T>(work: () => PromiseLike<T>, failed: string): Promise<T> {
  try {
    return await work();
  } catch (error) {
    console.error(error);
    return stop([failed, "Fix the cause and run db-push again."]);
  }
}

const lockHolder = new SQL({ url: databaseUrl, max: 1 });
async function waitForOtherPushes(): Promise<void> {
  const connection = await lockHolder.reserve();
  const [{ locked }] = await connection<[{ locked: boolean }]>`
    SELECT pg_try_advisory_lock(hashtext('myakiba db-push')) AS locked
  `;
  if (locked) return;
  console.log("Another db-push is running on this database. Waiting for it to finish.");
  await connection`SELECT pg_advisory_lock(hashtext('myakiba db-push'))`;
}
await attempt(
  waitForOtherPushes,
  "TAKING THE DB-PUSH LOCK FAILED. Nothing ran, so the database is as it was.",
);

const database = new SQL({ url: databaseUrl });
const integerItemIds = await attempt(
  () => database`
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'item' AND column_name = 'id'
      AND data_type = 'integer'
  `,
  "READING THE DATABASE FAILED. Nothing ran, so the database is as it was.",
);
if (integerItemIds.length > 0) {
  stop([
    "THIS DATABASE IS FROM v0.1.0, WHICH CANNOT BE UPGRADED. Nothing ran, so the database is as it was.",
    "Keep v0.1.0 for it, or start this release with an empty database. No later release can convert it either.",
  ]);
}
await attempt(
  () => refuseSharedSignIns(database),
  "CHECKING FOR SHARED SIGN-INS FAILED. Nothing ran, so the database is as it was.",
);
await attempt(
  () => database`CREATE EXTENSION IF NOT EXISTS pg_trgm`,
  "CREATING THE pg_trgm EXTENSION FAILED. The migration did not run, so the database is as it was.",
);
const migration = await attempt(
  () => migrateItemOwnership(database),
  "ITEM OWNERSHIP MIGRATION FAILED. It rolled back, so the database is as it was, retired tables included.",
);
console.log(`Item ownership migration: ${JSON.stringify(migration)}`);
const droppedTables = migration.status === "migrated" ? migration.droppedTables : [];
for (const { table, rows } of droppedTables) {
  console.log(`Dropped retired table ${table} (${rows} rows).`);
}
const paidMigration = await attempt(
  () => migratePaid(database),
  "PAID MIGRATION FAILED. It rolled back, so Orders and Collection Items keep their statuses and have no paid column. An Item ownership migration reported above has committed.",
);
console.log(`Paid migration: ${JSON.stringify(paidMigration)}`);
const orderPaidMigration = await attempt(
  () => migrateOrderPaid(database),
  "PAID-ON-ORDER MIGRATION FAILED. It rolled back, so every Order keeps its Paid and Collection Items keep their paid column. The steps reported above have committed.",
);
console.log(`Paid-on-Order migration: ${JSON.stringify(orderPaidMigration)}`);
const precisionMigration = await attempt(
  () => migrateReleasePrecision(database),
  "RELEASE DATE PRECISION MIGRATION FAILED. Any transaction it started rolled back, so Item Releases and Orders are as the step found them. The steps reported above have committed.",
);
console.log(`Release date precision migration: ${JSON.stringify(precisionMigration)}`);
const userFormats = await attempt(
  () => enforceUserFormats(database),
  "USER FORMATS STEP FAILED. It rolled back, so every user keeps their currency and date format, and the checks are as the step found them. The steps reported above have committed.",
);
console.log(`User formats: ${JSON.stringify(userFormats)}`);
const accountKey = await attempt(
  () => makeAccountsUnique(database),
  "ACCOUNT KEY STEP FAILED. It rolled back, so every account row is as the step found it. The steps reported above have committed.",
);
await database.close();
console.log(`Account key: ${JSON.stringify(accountKey)}`);

const child = Bun.spawn(["bunx", "drizzle-kit", "push", "--verbose"], {
  cwd: process.cwd(),
  env: process.env,
  stdin: "ignore",
  stdout: "pipe",
  stderr: "pipe",
});

const relay = async (stream: ReadableStream<Uint8Array>, destination: NodeJS.WriteStream) => {
  const decoder = new TextDecoder();
  let output = "";

  for await (const chunk of stream) {
    destination.write(chunk);
    output += decoder.decode(chunk, { stream: true });
  }

  output += decoder.decode();
  return output;
};

const [stdout, stderr, exitCode] = await Promise.all([
  relay(child.stdout, process.stdout),
  relay(child.stderr, process.stderr),
  child.exited,
]);

const output = `${stdout}\n${stderr}`;
const completed = SUCCESS_MESSAGES.some((message) => output.includes(message));

if (exitCode !== 0 || !completed) {
  stop([
    "SCHEMA PUSH FAILED. drizzle-kit's output above shows where it stopped. A TTY error means it stopped at a prompt.",
    ...(migration.status === "migrated"
      ? [
          "The Item ownership migration above has committed, so the database is migrated but not pushed, and main's Item writes fail until the new server starts.",
        ]
      : []),
    ...(paidMigration.status === "migrated"
      ? [
          "The Paid migration above has committed, so main's server shows every Order and Collection Item that had the Paid status as Ordered.",
        ]
      : []),
    ...(orderPaidMigration.status === "migrated" ||
    orderPaidMigration.status === "readded-column-dropped"
      ? [
          "The Paid-on-Order migration above has committed, so main's server fails on every read or write of a Collection Item's paid column.",
        ]
      : []),
    ...(precisionMigration.status === "migrated"
      ? [
          "The release date precision migration above has committed, so main's server fails on writes that insert an Item Release (saving a new Item with releases, or an Item Refresh that adds one) until the new server starts.",
        ]
      : []),
    ...(droppedTables.length > 0
      ? [
          "main's Import/Export and sync no longer work, because the retired tables went with that commit.",
        ]
      : []),
    "Fix the cause and run db-push again. It reports already-migrated and finishes the push.",
    "To undo the deploy instead, restore the pg_dump taken before it.",
  ]);
}

async function addWhatPushCannotDeclare(sql: SQL): Promise<void> {
  await writeOrderPaidMigratedComment(sql);
  await installOwnerGuards(sql);
  console.log("Item owner guards installed.");
}

const afterPush = new SQL({ url: databaseUrl });
try {
  await addWhatPushCannotDeclare(afterPush);
} finally {
  await afterPush.close();
  // Without the timeout, Bun can hold the process open for 10 s after a wait for the lock.
  await lockHolder.close({ timeout: 0 });
}
