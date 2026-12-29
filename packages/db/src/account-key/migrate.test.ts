import { expect, test } from "bun:test";
import type { SQL } from "bun";
import { snapshot, testDatabases } from "../../test/database";
import { PUSH_TIMEOUT, dbPush } from "../../test/push";
import { makeAccountsUnique } from "./migrate";

const databases = testDatabases();

const addUser = (sql: SQL, id: string) => sql`
  INSERT INTO "user" (id, name, email, username)
  VALUES (${id}, ${id}, ${`${id}@example.com`}, ${id})
`;

const addAccount = (sql: SQL, id: string, user: string, accountId: string, updated: string) => sql`
  INSERT INTO account (id, user_id, provider_id, account_id, updated_at)
  VALUES (${id}, ${user}, 'google', ${accountId}, ${updated})
`;

const legacyDatabase = async (accounts: (sql: SQL) => Promise<void>) =>
  databases.create(
    await databases.legacyTemplate(async (sql) => {
      await addUser(sql, "u1");
      await addUser(sql, "u2");
      await accounts(sql);
    }),
  );

async function accountIds(sql: SQL) {
  const accounts = await sql<{ id: string }[]>`SELECT id FROM account ORDER BY id`;
  return accounts.map(({ id }) => id);
}

const report = (output: string) => /Account key: (.*)/.exec(output)?.[1];

test(
  "db-push keeps the latest of one user's duplicate sign-ins, then the database refuses another; a second run changes nothing",
  async () => {
    const { sql, url } = await legacyDatabase(async (legacy) => {
      await addAccount(legacy, "older", "u1", "google-1", "2026-01-01");
      await addAccount(legacy, "latest", "u1", "google-1", "2026-03-01");
      await addAccount(legacy, "oldest", "u1", "google-1", "2025-01-01");
      await addAccount(legacy, "other-google", "u1", "google-2", "2025-01-01");
      await addAccount(legacy, "other-user", "u2", "google-3", "2025-01-01");
    });

    const first = await dbPush(url);
    expect(first.exitCode).toBe(0);
    expect(report(first.output)).toBe('{"status":"made-unique","duplicatesDeleted":2}');
    expect(await accountIds(sql)).toEqual(["latest", "other-google", "other-user"]);
    const again = addAccount(sql, "again", "u1", "google-1", "2026-04-01").execute();
    await expect(again).rejects.toMatchObject({
      errno: "23505",
      constraint: "account_provider_id_account_id_idx",
    });

    const pushed = await snapshot(sql);
    const second = await dbPush(url);
    expect(second.exitCode).toBe(0);
    expect(report(second.output)).toBe('{"status":"already-unique"}');
    expect(await snapshot(sql)).toEqual(pushed);
  },
  PUSH_TIMEOUT * 2,
);

test(
  "db-push stops at a sign-in that different users hold before it changes anything, and names its rows",
  async () => {
    const { sql, url } = await legacyDatabase(async (legacy) => {
      await addAccount(legacy, "shared-1", "u1", "google-1", "2026-01-01");
      await addAccount(legacy, "shared-2", "u2", "google-1", "2026-03-01");
      await addAccount(legacy, "twice-1", "u1", "google-2", "2026-01-01");
      await addAccount(legacy, "twice-2", "u1", "google-2", "2026-03-01");
    });
    const before = await snapshot(sql);

    const stopped = await dbPush(url);

    expect(stopped.exitCode).toBe(1);
    expect(stopped.output).toContain("google: account rows shared-1 (user u1), shared-2 (user u2)");
    expect(stopped.output).toContain("Nothing ran, so the database is as it was.");
    expect(stopped.output).not.toContain("google-1");
    expect(await snapshot(sql)).toEqual(before);
  },
  PUSH_TIMEOUT,
);

test("a duplicate that a running server saves meanwhile is refused", async () => {
  const { sql } = await legacyDatabase(async (legacy) => {
    await addAccount(legacy, "saved", "u1", "google-1", "2026-01-01");
  });
  const running = await sql.reserve();
  await running`BEGIN`;
  await running`UPDATE account SET scope = 'held' WHERE id = 'saved'`;
  const migrated = makeAccountsUnique(sql);
  await Bun.sleep(200);
  const late = Promise.allSettled([addAccount(sql, "late", "u1", "google-1", "2026-04-01")]);
  await running`COMMIT`;
  await running.release();

  expect(await migrated).toEqual({ status: "made-unique", duplicatesDeleted: 0 });
  expect(await late).toMatchObject([{ status: "rejected", reason: { errno: "23505" } }]);
  expect(await accountIds(sql)).toEqual(["saved"]);
});

test("a fresh database has nothing to make unique", async () => {
  const { sql } = await databases.create();
  expect(await makeAccountsUnique(sql)).toEqual({ status: "fresh-database" });
});
