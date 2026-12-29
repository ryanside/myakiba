import { beforeEach, expect, mock, test } from "bun:test";
import { eq } from "drizzle-orm";
import { initLogger } from "evlog";
import * as authSchema from "@myakiba/db/schema/auth";
import { createTestDatabase } from "../../test/database";
import { testRedis } from "../../test/redis";

const { redis } = testRedis();
await mock.module("@myakiba/redis/client", () => ({ redis }));
initLogger({ enabled: false });
const db = await createTestDatabase();
const { auth } = await import("@myakiba/auth/server");
const { adapter, internalAdapter } = await auth.$context;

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
