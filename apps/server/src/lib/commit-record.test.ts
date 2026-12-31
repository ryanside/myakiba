import { beforeEach, describe, expect, test } from "bun:test";
import { sql } from "drizzle-orm";
import type { SQL } from "drizzle-orm";
import { newOrder, trashApp } from "../../test/trash";

const { db, send, seed, remove, undo } = await trashApp();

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

describe("a create sent again under its commit id", () => {
  const split = CREATES["a new Order for Order Items"];
  const list = CREATES["a List"];
  const firstOf = async (create: typeof split | typeof list) => {
    const commitId = crypto.randomUUID();
    const again = () => send("POST", create.path, { ...create.body, commitId });
    expect(await again()).toMatchObject({ status: 200 });
    return again;
  };
  const idOf = async (query: SQL) => {
    const [row] = await db.execute<{ id: string }>(query);
    return row?.id ?? "";
  };
  const listId = () => idOf(sql`SELECT id FROM list WHERE title = 'Wants'`);
  const splitId = () => idOf(sql`SELECT id FROM "order" WHERE title = ${newOrder.title}`);

  test("makes a new List after the first was deleted", async () => {
    const again = await firstOf(list);
    const first = await listId();
    await remove("/lists", { listIds: [first] });

    expect(await again()).toMatchObject({ status: 200 });
    expect(await again()).toMatchObject({ status: 200 });

    expect(await count(list.made)).toBe(1);
    expect(await listId()).not.toBe(first);
  });

  test("finds the first List again after its delete was undone", async () => {
    const again = await firstOf(list);
    const first = await listId();
    await undo(await remove("/lists", { listIds: [first] }));

    expect(await again()).toEqual({ status: 200, body: { id: first } });

    expect(await count(list.made)).toBe(1);
  });

  test("makes a new Order after its items were moved away and it was deleted", async () => {
    const again = await firstOf(split);
    const first = await splitId();
    expect(
      await send("PUT", "/orders/move-items", {
        targetOrderId: "order-1",
        collectionIds: split.body.collectionIds,
      }),
    ).toMatchObject({ status: 200 });
    await remove("/orders", { orderIds: [first] });

    expect(await again()).toMatchObject({ status: 200 });
    expect(await again()).toMatchObject({ status: 200 });

    expect(await count(split.made)).toBe(1);
    expect(
      await count(
        sql`SELECT count(*)::int AS made FROM collection WHERE order_id = ${await splitId()}`,
      ),
    ).toBe(2);
  });

  test.each([
    [
      "moved to another Order",
      () => send("PUT", "/orders/move-items", { targetOrderId: "order-1", collectionIds: ["c-2"] }),
      [{ order_id: "order-1" }],
    ],
    ["deleted", () => send("DELETE", "/orders/items", { collectionIds: ["c-2"] }), []],
  ])("stays a repeat after one of its items was %s", async (_how, takeAway, left) => {
    const again = await firstOf(split);
    expect(await takeAway()).toMatchObject({ status: 200 });

    expect(await again()).toMatchObject({ status: 200 });

    expect(await count(split.made)).toBe(1);
    expect([...(await db.execute(sql`SELECT order_id FROM collection WHERE id = 'c-2'`))]).toEqual(
      left,
    );
  });

  test("stays a repeat after other records were moved and deleted", async () => {
    const [againList, againSplit] = [await firstOf(list), await firstOf(split)];
    await remove("/lists", { listIds: ["list-1"] });
    const other = { targetOrderId: "order-2", collectionIds: ["c-owned"] };
    expect(await send("PUT", "/orders/move-items", other)).toMatchObject({ status: 200 });

    expect(await againList()).toMatchObject({ status: 200 });
    expect(await againSplit()).toMatchObject({ status: 200 });

    expect([await count(list.made), await count(split.made)]).toEqual([1, 1]);
  });
});
