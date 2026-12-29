import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { newOrder, trashApp } from "../../test/trash";

const { db, send, seed } = await trashApp();

beforeEach(seed);

const CREATES = {
  "a List": {
    path: "/lists",
    body: { title: "Wants", description: "" },
    otherBody: { title: "Needs", description: "" },
    made: sql`SELECT count(*)::int AS made FROM list WHERE title = 'Wants'`,
  },
  "a new Order for Order Items": {
    path: "/orders/split",
    body: { collectionIds: ["c-ordered", "c-2"], newOrder },
    otherBody: { collectionIds: ["c-ordered"], newOrder },
    made: sql`SELECT count(*)::int AS made FROM "order" WHERE title = ${newOrder.title}`,
  },
};

const REUSED = { status: 409, body: "This was already saved with different choices" };

async function count(made: SQL) {
  const [row] = await db.execute<{ made: number }>(made);
  return row?.made;
}

describe.each(Object.entries(CREATES))("%s", (_name, { path, body, otherBody, made }) => {
  const create = (sent: typeof body | typeof otherBody, commitId?: string) =>
    send("POST", path, { ...sent, ...(commitId !== undefined && { commitId }) });

  test("is made again by the same choices under another commit id, or under none", async () => {
    const sent = [
      await create(body, crypto.randomUUID()),
      await create(body, crypto.randomUUID()),
      await create(body),
      await create(body),
    ];

    expect(sent.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    expect(await count(made)).toBe(4);
  });

  test("is not made by a commit id that saved other choices", async () => {
    const commitId = crypto.randomUUID();
    expect(await create(otherBody, commitId)).toMatchObject({ status: 200 });
    const before = await count(made);

    expect(await create(body, commitId)).toEqual(REUSED);

    expect(await count(made)).toBe(before);
  });

  test("refuses a commit id that is not a UUID", async () => {
    expect(await create(body, "again")).toMatchObject({ status: 422 });
    expect(await count(made)).toBe(0);
  });
});

test("a commit id that made a List makes no Order", async () => {
  const commitId = crypto.randomUUID();
  const { "a List": list, "a new Order for Order Items": split } = CREATES;
  expect(await send("POST", list.path, { ...list.body, commitId })).toMatchObject({ status: 200 });

  expect(await send("POST", split.path, { ...split.body, commitId })).toEqual(REUSED);

  expect(await count(split.made)).toBe(0);
});
