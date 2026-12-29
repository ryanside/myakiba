import { beforeEach, expect, mock, spyOn, test } from "bun:test";
import { eq } from "drizzle-orm";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { createTestDatabase } from "../../test/database";
import { testRedis } from "../../test/redis";
import { MEETINGS } from "../../test/twice";

const { redis } = testRedis();
await mock.module("@myakiba/redis/client", () => ({ redis }));
initLogger({ enabled: false });
const db = await createTestDatabase();
const { auth } = await import("@myakiba/auth/server");
const { publicRoutes } = await import("./public-routes");
const { adapter, internalAdapter, password } = await auth.$context;
spyOn(globalThis, "fetch").mockImplementation(
  Object.assign(async () => Response.json({ success: true }), { preconnect: () => {} }),
);
const [[, bothPastTheirReads]] = MEETINGS;

const google = (userId: string) => ({
  providerId: "google",
  accountId: "google-1",
  userId,
  accessToken: `access of ${userId}`,
});
const holders = () =>
  db
    .select({ id: authSchema.account.id, userId: authSchema.account.userId })
    .from(authSchema.account)
    .where(eq(authSchema.account.accountId, "google-1"));
const uniqueViolation = { cause: { errno: "23505" } };

beforeEach(async () => {
  await db.delete(authSchema.user);
  for (const name of ["collector", "other"]) {
    await db
      .insert(authSchema.user)
      .values({ id: name, name, username: name, email: `${name}@example.com` });
  }
});

test("a Google account that the same person's other request linked first is answered with its row", async () => {
  const first = await internalAdapter.linkAccount(google("collector"));

  const second = await internalAdapter.linkAccount(google("collector"));

  expect(second).toEqual(first);
  expect(await holders()).toEqual([{ id: first.id, userId: "collector" }]);
});

test("the same holds in a Better Auth transaction, which a first Google sign-in runs in", async () => {
  const first = await internalAdapter.linkAccount(google("collector"));
  const now = new Date();

  const second = await adapter.transaction((transaction) =>
    transaction.create({
      model: "account",
      data: { ...google("collector"), createdAt: now, updatedAt: now },
    }),
  );

  expect(second).toMatchObject({ id: first.id, userId: "collector" });
  expect(await holders()).toEqual([{ id: first.id, userId: "collector" }]);
});

test("a Google account that another user holds is refused and stays with that user", async () => {
  const { id } = await internalAdapter.linkAccount(google("other"));

  await expect(internalAdapter.linkAccount(google("collector"))).rejects.toMatchObject(
    uniqueViolation,
  );

  expect(await holders()).toEqual([{ id, userId: "other" }]);
});

test("outside an admin's create-user a taken email stays the error Better Auth expects", async () => {
  await expect(
    internalAdapter.createUser(
      { name: "Again", email: "collector@example.com" },
      { method: "email-password" },
    ),
  ).rejects.toMatchObject(uniqueViolation);
});

test("two of an admin's create-user at once make one user, and the second answers 400", async () => {
  await db.update(authSchema.user).set({ role: "admin", emailVerified: true });
  await internalAdapter.linkAccount({
    providerId: "credential",
    accountId: "collector",
    userId: "collector",
    password: await password.hash("password-123456"),
  });
  const post = (path: string, body: Readonly<Record<string, string>>, cookie = "") =>
    publicRoutes.handle(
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
  const signedIn = await post("/sign-in/email", {
    email: "collector@example.com",
    password: "password-123456",
  });
  const cookie = signedIn.headers
    .getSetCookie()
    .map((entry) => entry.split(";")[0])
    .join("; ");
  const create = () =>
    post("/admin/create-user", { name: "New", email: "new@example.com" }, cookie);

  const answers = await bothPastTheirReads(create, create);

  expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 400]);
  const refused = answers.find(({ status }) => status === 400);
  const later = await create();
  expect(later.status).toBe(400);
  expect(await refused?.json()).toEqual(await later.json());
  expect(await db.$count(authSchema.user, eq(authSchema.user.email, "new@example.com"))).toBe(1);
});
