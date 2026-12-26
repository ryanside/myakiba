import { beforeEach, expect, mock, spyOn, test } from "bun:test";
import { sql } from "drizzle-orm";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { list } from "@myakiba/db/schema/figure";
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
const { routes } = await import("../routes");

// Turnstile is the only service these requests reach outside the server, and it accepts every visitor.
spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(async () => Response.json({ success: true }), { preconnect: () => {} }),
);

const PASSWORD = "password-123456";
const { password } = await auth.$context;
const passwordHash = await password.hash(PASSWORD);

type Sent = { readonly cookie?: string; readonly body?: unknown };

const send = (method: string, path: string, { cookie = "", body }: Sent = {}) =>
  routes.handle(
    new Request(`http://localhost:3000/api${path}`, {
      method,
      headers: {
        "content-type": "application/json",
        origin: "http://localhost:3001",
        "x-captcha-response": "token",
        cookie,
      },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    }),
  );

async function signIn(name: string) {
  const response = await send("POST", "/auth/sign-in/email", {
    body: { email: `${name}@example.com`, password: PASSWORD },
  });
  const cookie = response.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  return cookie;
}

async function rowsOf(userId: string) {
  const [rows] = await db.execute(sql`SELECT
    (SELECT max(name) FROM "user" WHERE id = ${userId}) AS name,
    (SELECT array_agg(provider_id ORDER BY provider_id) FROM account WHERE user_id = ${userId}) AS accounts,
    (SELECT array_agg(title) FROM list WHERE user_id = ${userId}) AS lists,
    (SELECT count(*)::int FROM trash WHERE user_id = ${userId}) AS trash`);
  return rows;
}
const UNTOUCHED = {
  name: "bob",
  accounts: ["credential", "google"],
  lists: ["Bob's List"],
  trash: 1,
};

/** Bob is signed in, with one List and another in Trash. */
let cookie = "";
beforeEach(async () => {
  redisStore.clear();
  await db.execute('TRUNCATE "user" CASCADE');
  for (const name of ["alice", "bob"]) {
    await db.insert(authSchema.user).values({
      id: name,
      name,
      username: name,
      email: `${name}@example.com`,
      emailVerified: true,
    });
    await db.insert(authSchema.account).values(
      [
        { id: `${name}-password`, providerId: "credential", password: passwordHash },
        { id: `${name}-google`, providerId: "google" },
      ].map((account) => ({ ...account, accountId: name, userId: name, updatedAt: new Date() })),
    );
  }
  await db.insert(list).values([
    { id: "kept", userId: "bob", title: "Bob's List" },
    { id: "deleted", userId: "bob", title: "Deleted List" },
  ]);
  cookie = await signIn("bob");
  await send("DELETE", "/lists", { cookie, body: { listIds: ["deleted"] } });
});

const dataRequests = [
  ["DELETE", "/trash", { all: true }],
  ["POST", "/lists", { title: "Typed in Alice's window", description: "" }],
  ["GET", "/lists?limit=10&offset=0", undefined],
  ["GET", "/trash?limit=10&offset=0", undefined],
] as const;

const accountRequests = [
  ["POST", "/auth/delete-user", { password: PASSWORD }],
  ["POST", "/auth/change-password", { currentPassword: PASSWORD, newPassword: "password-654321" }],
  ["POST", "/auth/update-user", { name: "Alice's new name" }],
  ["POST", "/auth/unlink-account", { accountId: "bob-google" }],
  ["POST", "/auth/revoke-other-sessions", {}],
  ["GET", "/auth/list-sessions", undefined],
  ["GET", "/auth/list-accounts", undefined],
] as const;

const naming = (path: string, account: string) =>
  `${path}${path.includes("?") ? "&" : "?"}account=${account}`;

test.each([...dataRequests, ...accountRequests])(
  "%s %s from a page that shows Alice does nothing to Bob, who is signed in",
  async (method, path, body) => {
    const response = await send(method, naming(path, "alice"), { cookie, body });

    expect(response.status).toBe(412);
    expect(await response.text()).not.toContain("Bob");
    expect(await rowsOf("bob")).toEqual(UNTOUCHED);
  },
);

test.each([...dataRequests, ...accountRequests])(
  "%s %s answers a page that shows Bob",
  async (method, path, body) => {
    const response = await send(method, naming(path, "bob"), { cookie, body });
    expect(response.status).toBe(200);
  },
);

test.each([...dataRequests, ...accountRequests])(
  "%s %s answers a page that names no account, as one opened before the deploy does",
  async (method, path, body) => {
    const response = await send(method, path, { cookie, body });
    expect(response.status).toBe(200);
  },
);
