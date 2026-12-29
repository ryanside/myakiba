import type { SQL } from "bun";

export type AccountKeyReport =
  | { readonly status: "fresh-database" }
  | { readonly status: "already-unique" }
  | { readonly status: "made-unique"; readonly duplicatesDeleted: number };

export async function refuseSharedSignIns(sql: SQL): Promise<void> {
  const [found] = await sql<[{ accounts: boolean }]>`
    SELECT to_regclass('public.account') IS NOT NULL AS accounts
  `;
  if (!found.accounts) return;
  const shared = await sql<{ provider: string; rows: string }[]>`
    SELECT provider_id AS provider,
      string_agg(format('%s (user %s)', id, user_id), ', ' ORDER BY id) AS rows
    FROM account GROUP BY provider_id, account_id HAVING count(DISTINCT user_id) > 1
    ORDER BY rows
  `;
  if (shared.length === 0) return;
  throw new Error(
    [
      "Different users hold the same sign-in, and deleting a row takes that user's way to sign in, so a person must choose. Of each line, keep the account rows of one user and delete the others:",
      ...shared.map(({ provider, rows }) => `  ${provider}: account rows ${rows}`),
    ].join("\n"),
  );
}

/**
 * Better Auth of an earlier release could save one person's sign-in twice. The index is made here
 * and not by the push, so a server still running cannot add a duplicate between the two.
 */
export async function makeAccountsUnique(sql: SQL): Promise<AccountKeyReport> {
  return sql.begin(async (tx) => {
    const [found] = await tx<[{ accounts: boolean; index: boolean }]>`
      SELECT to_regclass('public.account') IS NOT NULL AS accounts,
        to_regclass('public.account_provider_id_account_id_idx') IS NOT NULL AS index
    `;
    if (!found.accounts) return { status: "fresh-database" };
    if (found.index) return { status: "already-unique" };

    await tx`LOCK TABLE account IN SHARE ROW EXCLUSIVE MODE`;
    await refuseSharedSignIns(tx);
    const { count } = await tx`
      DELETE FROM account WHERE id IN (
        SELECT id FROM (
          SELECT id, row_number() OVER (
            PARTITION BY provider_id, account_id ORDER BY updated_at DESC, created_at DESC, id
          ) AS place
          FROM account
        ) AS ranked
        WHERE place > 1
      )
    `;
    await tx`
      CREATE UNIQUE INDEX account_provider_id_account_id_idx ON account (provider_id, account_id)
    `;
    return { status: "made-unique", duplicatesDeleted: Number(count) };
  });
}
