import { expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";
import { cookiesOf, linkIn, WEB_ORIGINS, wholeApp } from "../../test/whole-app";
import type { Sent } from "../../test/whole-app";

const { db, mails, redis, send } = await wholeApp();

const DAY_MS = 24 * 60 * 60 * 1000;
const writes = z.array(z.object({ write: z.string() }));
const kept = z.object({ session: z.object({ token: z.string() }) }).loose();

await db.execute("CREATE TABLE written (write text)");
await db.execute(`CREATE FUNCTION note_write() RETURNS trigger LANGUAGE plpgsql AS $$
  BEGIN INSERT INTO written VALUES (lower(TG_OP) || ' ' || TG_TABLE_NAME); RETURN NULL; END $$`);
await db.execute(`DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'written' LOOP
    EXECUTE format('CREATE TRIGGER note_write AFTER INSERT OR UPDATE OR DELETE ON %I
      FOR EACH ROW EXECUTE FUNCTION note_write()', t);
  END LOOP; END $$`);

const written: Record<string, readonly string[]> = {};
async function step(name: string, path: string, sent?: Sent) {
  const response = await send(path, sent);
  if (response.status >= 400)
    throw new Error(`${name}: ${response.status} ${await response.text()}`);
  const rows = await db.execute(sql`DELETE FROM written RETURNING write`);
  written[name] = writes.parse([...rows]).map(({ write }) => write);
  return response;
}

const sessionKeys = () => [...redis].filter(([, value]) => value.includes('"session"'));

function ageSessionsByDays(days: number) {
  for (const [key, value] of sessionKeys()) {
    const { session, ...rest } = parseJson(kept, value).unwrap();
    const expiresAt = new Date(Date.now() + (7 - days) * DAY_MS);
    const updatedAt = new Date(Date.now() - days * DAY_MS);
    redis.set(key, JSON.stringify({ ...rest, session: { ...session, expiresAt, updatedAt } }));
  }
}

test("Postgres keeps people and their ways to sign in; sessions, links and counts live in Redis", async () => {
  const [origin] = WEB_ORIGINS;
  const email = "collector@example.com";
  const uncached = "/api/auth/get-session?disableCookieCache=true";
  const signIn = { body: { email, password: "password-1234" } };

  await step("sign-up", "/api/auth/sign-up/email", { body: { ...signIn.body, name: "Collector" } });
  const { pathname, search } = linkIn(mails.at(-1));
  await step("verify the address", `${pathname}${search}`);
  const cookie = cookiesOf(await step("sign-in", "/api/auth/sign-in/email", signIn));
  await step("read the session", uncached, { cookie });
  await step("list the sessions", "/api/auth/list-sessions", { cookie });
  ageSessionsByDays(3);
  await step("renew the session", uncached, { cookie });
  await step("start with Google", "/api/auth/sign-in/social", {
    body: { provider: "google", callbackURL: `${origin}/dashboard` },
  });
  await step("sign-out", "/api/auth/sign-out", { cookie, body: {} });
  await step("ask for a reset", "/api/auth/request-password-reset", {
    body: { email, redirectTo: `${origin}/reset-password` },
  });
  const token = linkIn(mails.at(-1)).pathname.split("/").at(-1);
  const newPassword = "new-password-1234";
  await step("reset the password", "/api/auth/reset-password", { body: { newPassword, token } });
  const again = { body: { email, password: newPassword } };
  await step("sign-in again", "/api/auth/sign-in/email", again);

  expect(sessionKeys()).toHaveLength(1);
  expect(written).toEqual({
    "sign-up": ["insert user", "insert account"],
    "verify the address": ["update user"],
    "sign-in": [],
    "read the session": [],
    "list the sessions": [],
    "renew the session": [],
    "start with Google": [],
    "sign-out": [],
    "ask for a reset": [],
    "reset the password": ["update account"],
    "sign-in again": [],
  });
});
