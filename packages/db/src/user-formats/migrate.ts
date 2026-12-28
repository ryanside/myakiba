import { CURRENCIES, DATE_FORMATS } from "@myakiba/contracts/shared/constants";
import type { SQL } from "bun";

export type UserFormatsReport =
  | { readonly status: "fresh-database" }
  | {
      readonly status: "checked";
      readonly currenciesReset: number;
      readonly dateFormatsReset: number;
      readonly outdatedChecksDropped: readonly string[];
    };

type Format = {
  readonly column: string;
  readonly check: string;
  readonly listed: readonly string[];
  readonly fallback: string;
};

const CURRENCY: Format = {
  column: "currency",
  check: "user_currency_check",
  listed: CURRENCIES,
  fallback: "USD",
};
const DATE_FORMAT: Format = {
  column: "date_format",
  check: "user_date_format_check",
  listed: DATE_FORMATS,
  fallback: "MM/DD/YYYY",
};

async function hasOutdatedCheck(tx: SQL, { check, listed }: Format): Promise<boolean> {
  const [existing] = await tx<{ definition: string }[]>`
    SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid = 'public.user'::regclass AND conname = ${check}
  `;
  if (!existing) return false;
  const allowed = [...existing.definition.matchAll(/'([^']*)'/g)].map(([, value]) => value);
  return allowed.join(",") !== listed.join(",");
}

async function resetUnlisted(tx: SQL, { column, listed, fallback }: Format): Promise<number> {
  const values = listed.map((value) => `'${value}'`).join(", ");
  const { count } = await tx.unsafe(
    `UPDATE "user" SET ${column} = '${fallback}' WHERE ${column} NOT IN (${values})`,
  );
  return count;
}

export async function resetUserFormats(sql: SQL): Promise<UserFormatsReport> {
  return sql.begin(async (tx) => {
    const [{ hasUsers }] = await tx<[{ hasUsers: boolean }]>`
      SELECT to_regclass('public.user') IS NOT NULL AS "hasUsers"
    `;
    if (!hasUsers) return { status: "fresh-database" };

    // drizzle-kit push compares checks by name, so it never updates one whose list has changed.
    const outdatedChecksDropped: string[] = [];
    for (const format of [CURRENCY, DATE_FORMAT]) {
      if (!(await hasOutdatedCheck(tx, format))) continue;
      await tx.unsafe(`ALTER TABLE "user" DROP CONSTRAINT "${format.check}"`);
      outdatedChecksDropped.push(format.check);
    }
    return {
      status: "checked",
      currenciesReset: await resetUnlisted(tx, CURRENCY),
      dateFormatsReset: await resetUnlisted(tx, DATE_FORMAT),
      outdatedChecksDropped,
    };
  });
}
