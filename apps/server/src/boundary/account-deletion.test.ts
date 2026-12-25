import { beforeEach, describe, expect, mock, spyOn, test } from "bun:test";
import { sql } from "drizzle-orm";
import { Elysia } from "elysia";
import { initLogger } from "evlog";
import * as z from "zod";
import * as authSchema from "@myakiba/db/schema/auth";
import { collection, item } from "@myakiba/db/schema/figure";
import { createTestDatabase } from "../../test/database";

const redisStore = new Map<string, string>();
await mock.module("@myakiba/redis/client", () => ({
  redis: {
    get: async (key: string) => redisStore.get(key) ?? null,
    set: async (key: string, value: string) => {
      redisStore.set(key, value);
      return "OK";
    },
    del: async (key: string) => Number(redisStore.delete(key)),
    // The auth package's only eval is its rate-limit counter script.
    eval: async (_script: string, _keys: number, key: string) => {
      const count = Number(redisStore.get(key) ?? 0) + 1;
      redisStore.set(key, String(count));
      return count;
    },
  },
}));
initLogger({ enabled: false });

const db = await createTestDatabase();
const { auth } = await import("@myakiba/auth/server");
const { publicRoutes } = await import("./public-routes");
const { default: collectionRouter } = await import("../routers/collection/index");
const app = new Elysia()
  .use(publicRoutes)
  .use(new Elysia({ prefix: "/api" }).use(collectionRouter));

// Turnstile is the only service these requests reach outside the server, and it accepts every visitor.
spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(async () => Response.json({ success: true }), { preconnect: () => {} }),
);

const PASSWORD = "password-123456";
const { password } = await auth.$context;
const passwordHash = await password.hash(PASSWORD);

const post = (path: string, cookie: string, body: Readonly<Record<string, string>>) =>
  app.handle(
    new Request(`http://localhost:3000/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
        "x-captcha-response": "token",
        cookie,
      },
      body: JSON.stringify(body),
    }),
  );

async function signIn(name: string) {
  const response = await post("/sign-in/email", "", {
    email: `${name}@example.com`,
    password: PASSWORD,
  });
  const cookie = response.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  return { status: response.status, cookie };
}

const deleteAccount = (cookie: string) => post("/delete-user", cookie, { password: PASSWORD });

const collectionPage = z.object({ totalCount: z.number() });
async function ownedItems(cookie: string) {
  const response = await app.handle(
    new Request("http://localhost:3000/api/collection/ids", { headers: { cookie } }),
  );
  return collectionPage.parse(await response.json()).totalCount;
}

async function rowsOf(userId: string) {
  const [rows] = await db.execute(sql`SELECT
    (SELECT count(*)::int FROM "user" WHERE id = ${userId}) AS users,
    (SELECT array_agg(provider_id ORDER BY provider_id) FROM account WHERE user_id = ${userId}) AS accounts,
    (SELECT count(*)::int FROM collection WHERE user_id = ${userId}) AS items`);
  return rows;
}
const WHOLE = { users: 1, accounts: ["credential", "google"], items: 1 };
const GONE = { users: 0, accounts: null, items: 0 };

beforeEach(async () => {
  redisStore.clear();
  await db.execute("DROP TRIGGER IF EXISTS fail_deletion ON collection");
  await db.execute('TRUNCATE "user" CASCADE');
  for (const name of ["collector", "admin"]) {
    await db.insert(authSchema.user).values({
      id: name,
      name,
      username: name,
      email: `${name}@example.com`,
      emailVerified: true,
      role: name === "admin" ? "admin" : "user",
    });
    await db.insert(authSchema.account).values(
      [
        {
          id: `${name}-password`,
          accountId: name,
          providerId: "credential",
          password: passwordHash,
        },
        { id: `${name}-google`, accountId: `google-${name}`, providerId: "google" },
      ].map((account) => ({ ...account, userId: name, updatedAt: new Date() })),
    );
    await db
      .insert(item)
      .values({ id: `miku-${name}`, ownerId: name, externalId: 186, title: "Hatsune Miku" });
    await db.insert(collection).values({ id: name, userId: name, itemId: `miku-${name}` });
  }
});

/** Deleting the user row fails once its cascade reaches the user's Collection Items. */
async function whileDeletionFails(request: () => Promise<Response>) {
  await db.execute(`CREATE OR REPLACE FUNCTION fail_deletion() RETURNS trigger LANGUAGE plpgsql
    AS $$ BEGIN RAISE EXCEPTION 'the deletion fails partway'; END $$`);
  await db.execute(`CREATE TRIGGER fail_deletion AFTER DELETE ON collection
    FOR EACH ROW EXECUTE FUNCTION fail_deletion()`);
  const response = await request();
  await db.execute("DROP TRIGGER fail_deletion ON collection");
  return response;
}

/** The first statement of the request that waits for the lock is cancelled there. */
async function whileCancelledAt(lock: string, request: () => Promise<Response>) {
  return db.transaction(async (tx) => {
    await tx.execute(lock);
    const pending = request();
    for (;;) {
      const cancelled = await tx.execute(sql`SELECT pg_cancel_backend(pid) FROM pg_stat_activity
        WHERE datname = current_database() AND wait_event_type = 'Lock'`);
      if (cancelled.length > 0) return pending;
      const early = await Promise.race([pending, Bun.sleep(5)]);
      if (early) {
        const body = await early.text();
        throw new Error(`The request ended before it reached the lock: ${early.status} ${body}`);
      }
    }
  });
}

/** Deleting the user row waits for a locked Collection Item, and Postgres cancels it there. */
const whileDeletionIsCancelled = (request: () => Promise<Response>) =>
  whileCancelledAt("SELECT id FROM collection FOR UPDATE", request);

describe.each([
  ["fails partway", whileDeletionFails],
  ["is cancelled", whileDeletionIsCancelled],
] as const)("an account deletion that %s", (_, interrupted) => {
  test("leaves the account whole, and the person signs in and deletes it again", async () => {
    const { cookie } = await signIn("collector");

    const failed = await interrupted(() => deleteAccount(cookie));

    expect(failed.status).toBe(500);
    expect(await rowsOf("collector")).toEqual(WHOLE);
    const again = await signIn("collector");
    expect(again.status).toBe(200);
    expect(await ownedItems(again.cookie)).toBe(1);
    const deleted = await deleteAccount(again.cookie);
    expect(deleted.status).toBe(200);
    expect(await rowsOf("collector")).toEqual(GONE);
    const gone = await signIn("collector");
    expect(gone.status).toBe(401);
    expect(await rowsOf("admin")).toEqual(WHOLE);
  });

  test("keeps the Google sign-in of a person who has no password", async () => {
    const { cookie } = await signIn("collector");
    await db.execute("DELETE FROM account WHERE id = 'collector-password'");
    const deleteWithoutPassword = () => post("/delete-user", cookie, {});

    const failed = await interrupted(deleteWithoutPassword);

    expect(failed.status).toBe(500);
    expect(await rowsOf("collector")).toEqual({ ...WHOLE, accounts: ["google"] });
    const deleted = await deleteWithoutPassword();
    expect(deleted.status).toBe(200);
    expect(await rowsOf("collector")).toEqual(GONE);
  });

  test("by an admin leaves the account whole, and the admin removes it again", async () => {
    const { cookie } = await signIn("admin");
    const remove = () => post("/admin/remove-user", cookie, { userId: "collector" });

    const failed = await interrupted(remove);

    expect(failed.status).toBe(500);
    expect(await rowsOf("collector")).toEqual(WHOLE);
    const { status } = await signIn("collector");
    expect(status).toBe(200);
    const removed = await remove();
    expect(removed.status).toBe(200);
    expect(await rowsOf("collector")).toEqual(GONE);
  });
});

test("an account deletion that is cancelled before the user row leaves the account whole", async () => {
  const { cookie } = await signIn("collector");

  await whileCancelledAt('LOCK TABLE "user"', () => deleteAccount(cookie));

  expect(await rowsOf("collector")).toEqual(WHOLE);
  const again = await signIn("collector");
  expect(again.status).toBe(200);
  const deleted = await deleteAccount(again.cookie);
  expect(deleted.status).toBe(200);
  expect(await rowsOf("collector")).toEqual(GONE);
});

test("unlinking Google removes that account alone", async () => {
  const { cookie } = await signIn("collector");

  const unlinked = await post("/unlink-account", cookie, {
    accountId: "collector-google",
  });

  expect(unlinked.status).toBe(200);
  expect(await rowsOf("collector")).toEqual({ ...WHOLE, accounts: ["credential"] });
});
