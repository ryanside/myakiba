import { afterEach, expect, test } from "bun:test";
import { initLogger } from "evlog";
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";
import * as z from "zod";
import { parseJson } from "@myakiba/utils/parse-json";
import { clearRedis, redis } from "../test/redis";

initLogger({ silent: true });
const { auth } = await import("./server");
const { internalAdapter, options } = await betterAuth({
  ...auth.options,
  database: memoryAdapter({ user: [], account: [], session: [], verification: [] }),
  plugins: [],
}).$context;
const storage = options.secondaryStorage;
if (!storage) throw new Error("secondary storage missing");

const LIST = "active-sessions-collector";
const DAY = 24 * 60 * 60 * 1000;
const inDays = (days: number) => Date.now() + days * DAY;
const entry = (name: string, expiresAt = inDays(7)) => ({ token: name.repeat(32), expiresAt });
type Entry = ReturnType<typeof entry>;

const writeList = (...entries: readonly Entry[]) =>
  storage.set(LIST, JSON.stringify(entries), 7 * 24 * 60 * 60);
const listSchema = z.array(z.strictObject({ token: z.string(), expiresAt: z.int() }));
async function storedList() {
  const stored = await redis.get(LIST);
  return parseJson(listSchema, stored ?? "").unwrap();
}
async function listedTokens(userId = "collector") {
  const sessions = await internalAdapter.listSessions(userId);
  return sessions.map(({ token }) => token);
}

afterEach(clearRedis);

test("two sign-ins that both read the list before either wrote it are both on it", async () => {
  const [first, second] = [entry("a"), entry("b", inDays(8))];

  await writeList(first);
  await writeList(second);

  expect(await storedList()).toEqual([first, second]);
});

test("a write keeps the later expiry of a session, drops expired ones and lasts as long as the last", async () => {
  await redis.set(LIST, JSON.stringify([entry("a", inDays(3)), entry("b", inDays(-1))]));
  const later = entry("c", inDays(5));

  await writeList(entry("a", inDays(1)), later);

  const [kept, ...others] = await storedList();
  expect(kept?.token).toBe(entry("a").token);
  expect(kept?.expiresAt).toBeGreaterThan(inDays(2));
  expect(others).toEqual([later]);
  const left = await redis.pttl(LIST);
  expect(left).toBeGreaterThan(5 * DAY - 10_000);
  expect(left).toBeLessThanOrEqual(5 * DAY);
});

test("a deleted session leaves its user's list and the others stay", async () => {
  const { token: kept } = await internalAdapter.createSession("collector");
  const { token: deleted } = await internalAdapter.createSession("collector");

  await internalAdapter.deleteSessions([deleted]);

  expect(await redis.get(deleted)).toBeNull();
  expect(await storedList()).toEqual([expect.objectContaining({ token: kept })]);
  expect(await listedTokens()).toEqual([kept]);
});

test("the last session deleted leaves no list behind", async () => {
  const { token } = await internalAdapter.createSession("collector");

  await internalAdapter.deleteSession(token);

  expect(await redis.exists(token, LIST)).toBe(0);
});

test("deleting a list that was read as empty keeps a session created since", async () => {
  const { token } = await internalAdapter.createSession("collector");

  await storage.delete(LIST);

  expect(await listedTokens()).toEqual([token]);
});

test("revoking all of a user's sessions leaves none, and another user's stay", async () => {
  await internalAdapter.createSession("collector");
  await internalAdapter.createSession("collector");
  const { token } = await internalAdapter.createSession("other");

  await internalAdapter.deleteUserSessions("collector");

  expect(await listedTokens()).toEqual([]);
  expect(await redis.exists(LIST)).toBe(0);
  expect(await listedTokens("other")).toEqual([token]);
});
