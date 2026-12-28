import { CURRENCIES, DATE_FORMATS } from "@myakiba/contracts/shared/constants";
import type { SQL } from "bun";

export type UserFormatsReport =
  | { readonly status: "fresh-database" }
  | {
      readonly status: "checked";
      readonly currenciesReset: number;
      readonly dateFormatsReset: number;
      readonly outdatedChecksReplaced: readonly string[];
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

const inList = ({ column, listed }: Format) =>
  `${column} IN (${listed.map((value) => `'${value}'`).join(", ")})`;

type CheckState = "missing" | "outdated" | "current";

async function checkStateOf(tx: SQL, { check, listed }: Format): Promise<CheckState> {
  const [existing] = await tx<{ definition: string }[]>`
    SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint
    WHERE conrelid = 'public.user'::regclass AND conname = ${check}
  `;
  if (!existing) return "missing";
  const allowed = [...existing.definition.matchAll(/'([^']*)'/g)].map(([, value]) => value);
  return allowed.join(",") === listed.join(",") ? "current" : "outdated";
}

async function enforce(tx: SQL, format: Format) {
  const state = await checkStateOf(tx, format);
  if (state === "current") return { reset: 0, replaced: [] };

  // drizzle-kit push compares checks by name, so it never updates one whose list has changed.
  await tx.unsafe(`ALTER TABLE "user" DROP CONSTRAINT IF EXISTS "${format.check}"`);
  const { count } = await tx.unsafe(
    `UPDATE "user" SET ${format.column} = '${format.fallback}' WHERE NOT (${inList(format)})`,
  );
  await tx.unsafe(`ALTER TABLE "user" ADD CONSTRAINT "${format.check}" CHECK (${inList(format)})`);
  return { reset: Number(count), replaced: state === "outdated" ? [format.check] : [] };
}

export async function enforceUserFormats(sql: SQL): Promise<UserFormatsReport> {
  return sql.begin(async (tx) => {
    const [{ hasUsers }] = await tx<[{ hasUsers: boolean }]>`
      SELECT to_regclass('public.user') IS NOT NULL AS "hasUsers"
    `;
    if (!hasUsers) return { status: "fresh-database" };

    const currency = await enforce(tx, CURRENCY);
    const dateFormat = await enforce(tx, DATE_FORMAT);
    return {
      status: "checked",
      currenciesReset: currency.reset,
      dateFormatsReset: dateFormat.reset,
      outdatedChecksReplaced: [...currency.replaced, ...dateFormat.replaced],
    };
  });
}
