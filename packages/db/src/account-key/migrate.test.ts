import { expect, test } from "bun:test";
import type { SQL } from "bun";
import { testDatabases } from "../../test/database";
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
