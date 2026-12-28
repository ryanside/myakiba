import { expect, test } from "bun:test";
import type { SQL } from "bun";
import { snapshot, testDatabases } from "../../test/database";
import { PUSH_TIMEOUT, REPEATED_ON_EVERY_PUSH, dbPush, pushSchema } from "../../test/push";

const databases = testDatabases();

const addUser = (sql: SQL, id: string, currency: string, dateFormat: string) => sql`
  INSERT INTO "user" (id, name, email, username, currency, date_format)
  VALUES (${id}, ${id}, ${`${id}@example.com`}, ${id}, ${currency}, ${dateFormat})
`;

async function formatsOf(sql: SQL) {
  const users = await sql<{ id: string; formats: string }[]>`
    SELECT id, currency || ' ' || date_format AS formats FROM "user"
  `;
  return Object.fromEntries(users.map(({ id, formats }) => [id, formats]));
}

const resetReport = (output: string) => /User formats reset: (.*)/.exec(output)?.[1];

const NOTHING_RESET =
  '{"status":"checked","currenciesReset":0,"dateFormatsReset":0,"outdatedChecksDropped":[]}';

test(
  "db-push resets only unlisted currencies and date formats, then the database refuses them; a second run changes nothing",
  async () => {
    const { sql, url } = await databases.create(
      await databases.legacyTemplate(async (legacy) => {
        await addUser(legacy, "listed", "JPY", "YYYY/MM/DD");
        await addUser(legacy, "currency", "not-money", "DD/MM/YYYY");
        await addUser(legacy, "date", "EUR", "D.M.YYYY");
        await addUser(legacy, "both", "usd", "");
      }),
    );

    const first = await dbPush(url);
    expect(first.exitCode).toBe(0);
    expect(resetReport(first.output)).toBe(
      '{"status":"checked","currenciesReset":2,"dateFormatsReset":2,"outdatedChecksDropped":[]}',
    );
    expect(await formatsOf(sql)).toEqual({
      both: "USD MM/DD/YYYY",
      currency: "USD DD/MM/YYYY",
      date: "EUR MM/DD/YYYY",
      listed: "JPY YYYY/MM/DD",
    });
    for (const [currency, dateFormat, check] of [
      ["not-money", "MM/DD/YYYY", "user_currency_check"],
      ["USD", "D.M.YYYY", "user_date_format_check"],
    ] as const) {
      const refused = addUser(sql, "new", currency, dateFormat).execute();
      await expect(refused).rejects.toMatchObject({ errno: "23514", constraint: check });
    }

    const pushed = await snapshot(sql);
    const second = await dbPush(url);
    expect(second.exitCode).toBe(0);
    expect(resetReport(second.output)).toBe(NOTHING_RESET);
    expect(await snapshot(sql)).toEqual(pushed);
    expect(await pushSchema(url)).toMatchObject({
      applied: true,
      statements: REPEATED_ON_EVERY_PUSH,
    });
  },
  PUSH_TIMEOUT * 3,
);

test(
  "db-push replaces a check that an older release made from a shorter list, and resets nobody",
  async () => {
    const { sql, url } = await databases.create();
    const fresh = await dbPush(url);
    expect(fresh.exitCode).toBe(0);
    expect(resetReport(fresh.output)).toBe('{"status":"fresh-database"}');
    await addUser(sql, "saved", "USD", "DD/MM/YYYY");
    const current = await snapshot(sql);
    await sql`ALTER TABLE "user" DROP CONSTRAINT user_currency_check`;
    await sql`ALTER TABLE "user" ADD CONSTRAINT user_currency_check CHECK (currency IN ('USD', 'JPY'))`;

    const upgraded = await dbPush(url);
    expect(upgraded.exitCode).toBe(0);
    expect(resetReport(upgraded.output)).toBe(
      '{"status":"checked","currenciesReset":0,"dateFormatsReset":0,"outdatedChecksDropped":["user_currency_check"]}',
    );
    expect(await snapshot(sql)).toEqual(current);
    await addUser(sql, "new", "PEN", "DD/MM/YYYY");
  },
  PUSH_TIMEOUT * 2,
);
