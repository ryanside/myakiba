import { afterAll, beforeEach, expect, mock, test } from "bun:test";
import { Elysia } from "elysia";
import { eq, sql } from "drizzle-orm";
import Redis from "ioredis";
import * as authSchema from "@myakiba/db/schema/auth";
import { list } from "@myakiba/db/schema/figure";
import * as z from "zod";
import { createTestDatabase } from "../../../test/database";
import "../../../test/session";

const redisUrl = process.env.TEST_REDIS_URL;
if (!redisUrl) throw new Error("TEST_REDIS_URL is required: creating Lists counts its limit there");
const redis = new Redis(redisUrl);
await mock.module("@myakiba/redis/client", () => ({ redis }));

const db = await createTestDatabase();
const { default: listsRouter } = await import("./index");
const { default: trashRouter } = await import("../trash/index");
const app = new Elysia({ prefix: "/api" }).use(listsRouter).use(trashRouter);

const userId = `user-${crypto.randomUUID()}`;
const otherUserId = `other-${crypto.randomUUID()}`;
const attempts = `rl:list-create:${userId}`;

const FULL = {
  status: 409,
  body: "You have reached the limit of 1,000 Lists. Delete one you no longer need, then try again.",
};

afterAll(async () => {
  await redis.del(attempts);
  redis.disconnect();
});

beforeEach(async () => {
  await redis.del(attempts);
  await db.execute('DELETE FROM "user"');
  await db.insert(authSchema.user).values([
    { id: userId, name: "Ryan", email: "r@example.com", username: "ryan" },
    { id: otherUserId, name: "Aki", email: "a@example.com", username: "aki" },
  ]);
});

type JsonBody = Readonly<
  Record<string, string | readonly string[] | readonly Readonly<Record<string, string>>[]>
>;

async function send(method: string, path: string, body: JsonBody) {
  const response = await app.handle(
    new Request(`http://localhost/api${path}`, {
      method,
      headers: { "x-test-user": userId, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
  const json = response.headers.get("content-type")?.includes("json");
  return { status: response.status, body: json ? await response.json() : await response.text() };
}

type Repeat = { readonly commitId: string };

const create = (repeat?: Repeat) =>
  send("POST", "/lists", { title: "Grails", description: "", ...repeat });

const holdLists = (count: number, owner = userId) =>
  db.execute(sql`
    INSERT INTO list (id, user_id, title, position)
    SELECT ${owner} || '-' || n, ${owner}, 'Held ' || n, n
    FROM generate_series(1, ${count}::int) AS n`);

const listCount = () => db.$count(list, eq(list.userId, userId));

test("the 1,000th List is created, and the next is refused with what to do about it", async () => {
  await holdLists(999);

  expect(await create()).toMatchObject({ status: 200 });
  expect(await create()).toEqual(FULL);
  expect(await listCount()).toBe(1000);
});

test("two Lists created at once at 999 make one", async () => {
  await holdLists(999);

  const answers = await Promise.all([create(), create()]);

  expect(answers.map(({ status }) => status).toSorted()).toEqual([200, 409]);
  expect(await listCount()).toBe(1000);
});

test.each([
  ["at once", (repeat: Repeat) => Promise.all([create(repeat), create(repeat)])],
  [
    "again after its answer",
    async (repeat: Repeat) => [await create(repeat), await create(repeat)],
  ],
] as const)("the 1,000th List sent twice %s answers both with that List", async (_, twice) => {
  await holdLists(999);

  const [first, second] = await twice({ commitId: crypto.randomUUID() });

  expect(first).toMatchObject({ status: 200 });
  expect(second).toEqual(first);
  expect(await listCount()).toBe(1000);
});

test("a List with a field the route does not know answers 422 and creates nothing", async () => {
  const body = { title: "Grails", description: "", unknownField: "x" };

  expect(await send("POST", "/lists", body)).toMatchObject({
    status: 422,
    body: { errors: [{ code: "unrecognized_keys", keys: ["unknownField"] }] },
  });
  expect(await listCount()).toBe(0);
});

test("another account's Lists count for that account alone", async () => {
  await holdLists(1000, otherUserId);

  expect(await create()).toMatchObject({ status: 200 });
});

test("an Undo brings a List back to an account that filled up since", async () => {
  await holdLists(1000);
  const deleted = await send("DELETE", "/lists", { listIds: [`${userId}-1`] });
  const { batchId } = z.object({ batchId: z.string() }).parse(deleted.body);
  expect(await create()).toMatchObject({ status: 200 });

  expect(await send("POST", "/trash/restore", { batchId })).toMatchObject({
    status: 200,
    body: { restored: 1 },
  });
  expect(await listCount()).toBe(1001);
  expect(await create()).toEqual(FULL);
});

test("the 120th List in an hour is created, and the 121st answers 429 and creates nothing", async () => {
  await redis.set(attempts, "119", "EX", 3600);

  expect(await create()).toMatchObject({ status: 200 });
  expect(await create()).toMatchObject({ status: 429 });
  expect(await listCount()).toBe(1);
});

test.each([
  [
    "List add",
    "list-add",
    "PUT",
    "/lists/targets",
    { targets: [{ type: "item", id: "none" }], listIds: ["none"] },
  ],
  ["restore", "trash-restore", "POST", "/trash/restore", { batchId: crypto.randomUUID() }],
] as const)("the 601st %s in an hour answers 429", async (_, prefix, method, path, body) => {
  const key = `rl:${prefix}:${userId}`;
  await redis.set(key, "599", "EX", 3600);
  try {
    expect(await send(method, path, body)).toMatchObject({ status: 404 });
    expect(await send(method, path, body)).toMatchObject({ status: 429 });
  } finally {
    await redis.del(key);
  }
});
